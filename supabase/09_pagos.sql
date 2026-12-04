-- ============================================================
--  Servicom Group · Pagos con Mercado Pago (script 9)
--  Ejecutar después de 07_envios_checkout.sql. Se puede ejecutar
--  más de una vez.
--
--  Flujo:
--   1. api/pago.js llama a checkout_start: valida todo como antes,
--      reserva el stock y crea una "sesión de pago" (aún no es pedido).
--   2. El cliente paga en Mercado Pago.
--   3. Cuando Mercado Pago confirma el pago aprobado (aviso o retorno),
--      api/pago.js consulta el pago a Mercado Pago y llama a
--      checkout_finish, que crea el pedido. Desde ahí todo sigue igual:
--      contabilidad, dashboard y panel solo ven pedidos pagados.
--   4. Si no paga a tiempo o cancela, el stock vuelve (checkout_release).
--
--  Todas estas funciones solo las puede usar el servidor
--  (clave service_role). Desde el navegador no se pueden llamar.
-- ============================================================

-- ---------- 1. SESIONES DE PAGO ----------
create table if not exists public.checkout_sessions (
  id            uuid primary key default gen_random_uuid(),
  token         uuid not null default gen_random_uuid(),   -- llave del navegador del cliente
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  status        text not null default 'pendiente'
                check (status in ('pendiente','aprobado','cancelado','expirado')),
  customer      jsonb not null,
  items         jsonb not null,
  total         numeric(10,2) not null check (total > 0),
  client        text not null default '',                  -- huella del IP, para limitar abusos
  preference_id text not null default '',
  checkout_url  text not null default '',
  payment       jsonb not null default '{}'::jsonb,        -- último estado informado por Mercado Pago
  order_id      text references public.orders(id),
  updated_at    timestamptz not null default now()
);
create index if not exists checkout_sessions_pending_idx on public.checkout_sessions(status, expires_at);
create index if not exists checkout_sessions_client_idx on public.checkout_sessions(client, status);
alter table public.checkout_sessions enable row level security;
revoke all on public.checkout_sessions from anon, authenticated;

-- ---------- 2. VALIDAR Y RESERVAR (antes era parte de create_order) ----------
-- Valida datos, entrega y comprobante, descuenta el stock y calcula
-- el total. Devuelve {customer, items, total} sin crear nada.
create or replace function public.order_prepare(p_customer jsonb, p_items jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_item      jsonb;
  v_prod      public.products;
  v_qty       integer;
  v_items     jsonb := '[]'::jsonb;
  v_subtotal  numeric(10,2) := 0;
  v_shipping  numeric(10,2) := 0;
  v_threshold numeric(10,2);
  v_method    text;
  v_option_id text;
  v_option    public.delivery_options;
  v_address   text;
  v_reference text;
  v_district  text;
  v_rtype     text;
  v_ruc       text;
  v_bname     text;
begin
  if p_customer is null
     or coalesce(p_customer->>'dni','')   !~ '^[0-9]{8}$'
     or coalesce(p_customer->>'phone','') !~ '^[0-9]{9}$'
     or length(trim(coalesce(p_customer->>'name',''))) not between 2 and 120
     or length(trim(coalesce(p_customer->>'email',''))) not between 5 and 120
     or trim(coalesce(p_customer->>'email','')) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  then
    raise exception 'Los datos de contacto no son válidos';
  end if;

  if coalesce(p_customer->>'accepted_terms','') <> 'true' then
    raise exception 'Debes aceptar los términos y condiciones y la política de privacidad';
  end if;

  v_method    := coalesce(p_customer#>>'{delivery,method}', '');
  v_option_id := coalesce(p_customer#>>'{delivery,option_id}', '');
  if v_method not in ('envio','recojo') or v_option_id !~ '^[0-9]{1,18}$' then
    raise exception 'Elige si quieres envío a domicilio o recojo en sucursal';
  end if;

  select * into v_option from public.delivery_options
   where id = v_option_id::bigint and kind = v_method and active;
  if not found then
    raise exception 'La opción de entrega elegida ya no está disponible. Elige otra.';
  end if;

  if v_method = 'envio' then
    v_address   := trim(coalesce(p_customer->>'address',''));
    v_reference := trim(coalesce(p_customer->>'reference',''));
    v_district  := v_option.name;
    if length(v_address) not between 5 and 300 then
      raise exception 'Escribe la dirección de entrega';
    end if;
    if length(v_reference) > 200 then
      raise exception 'La referencia es demasiado larga (máximo 200 caracteres)';
    end if;
  else
    v_address   := v_option.name || case when v_option.detail <> '' then ' · ' || v_option.detail else '' end;
    v_reference := '';
    v_district  := '';
  end if;

  v_rtype := coalesce(p_customer#>>'{receipt,type}', 'boleta');
  if v_rtype not in ('boleta','factura') then
    raise exception 'Elige boleta o factura';
  end if;
  if v_rtype = 'factura' then
    v_ruc   := trim(coalesce(p_customer#>>'{receipt,ruc}',''));
    v_bname := trim(coalesce(p_customer#>>'{receipt,business_name}',''));
    if v_ruc !~ '^(10|15|16|17|20)[0-9]{9}$' then
      raise exception 'El RUC debe tener 11 dígitos y empezar con 10, 15, 16, 17 o 20';
    end if;
    if length(v_bname) not between 2 and 150 then
      raise exception 'Escribe la razón social para la factura';
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Tu carrito está vacío';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'Demasiados productos en un solo pedido';
  end if;

  -- Ordenados por id para evitar bloqueos cruzados entre compras simultáneas
  for v_item in
    select e from jsonb_array_elements(p_items) e order by (e->>'id')::bigint
  loop
    v_qty := (v_item->>'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 1000 then
      raise exception 'Cantidad inválida';
    end if;

    select * into v_prod from public.products
     where id = (v_item->>'id')::bigint
     for update;

    if not found or not v_prod.active then
      raise exception 'Uno de los productos ya no está disponible';
    end if;
    if v_prod.stock < v_qty then
      raise exception 'Stock insuficiente para "%": quedan % unidades', v_prod.name, v_prod.stock;
    end if;

    update public.products set stock = stock - v_qty where id = v_prod.id;

    v_items := v_items || jsonb_build_object(
      'id', v_prod.id, 'name', v_prod.name, 'price', v_prod.price, 'qty', v_qty);
    v_subtotal := v_subtotal + v_prod.price * v_qty;
  end loop;

  select free_shipping_threshold into v_threshold from public.store_settings where id;
  v_threshold := coalesce(v_threshold, 150);
  if v_method = 'envio' and v_subtotal < v_threshold then
    v_shipping := v_option.price;
  end if;

  return jsonb_build_object(
    'customer', jsonb_build_object(
      'dni',       p_customer->>'dni',
      'phone',     p_customer->>'phone',
      'name',      trim(p_customer->>'name'),
      'email',     lower(trim(p_customer->>'email')),
      'address',   v_address,
      'district',  v_district,
      'reference', v_reference,
      'delivery',  jsonb_build_object('method', v_method, 'option_id', v_option.id, 'option', v_option.name,
                                      'detail', v_option.detail, 'cost', v_shipping),
      'receipt',   jsonb_build_object('type', v_rtype, 'ruc', v_ruc, 'business_name', v_bname),
      'subtotal',  v_subtotal,
      'accepted_terms_at', now()),
    'items', v_items,
    'total', v_subtotal + v_shipping);
end;
$$;
revoke all on function public.order_prepare(jsonb, jsonb) from public, anon, authenticated;

-- create_order queda igual por dentro, pero ya no se puede llamar desde
-- el navegador: los pedidos de la tienda se crean al aprobarse el pago.
create or replace function public.create_order(p_customer jsonb, p_items jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_prep  jsonb := public.order_prepare(p_customer, p_items);
  v_order public.orders;
begin
  insert into public.orders (id, customer, items, total)
  values ('SG-' || to_char(now() at time zone 'America/Lima', 'YYYYMMDD') || '-' || nextval('public.orders_seq'),
          v_prep->'customer', v_prep->'items', (v_prep->>'total')::numeric)
  returning * into v_order;
  return jsonb_build_object(
    'id', v_order.id, 'date', v_order.created_at, 'customer', v_order.customer,
    'items', v_order.items, 'total', v_order.total, 'status', v_order.status,
    'token', v_order.access_token);
end;
$$;
revoke all on function public.create_order(jsonb, jsonb) from public, anon, authenticated;

-- ---------- 3. DEVOLVER EL STOCK ----------
create or replace function public.checkout_release(p_id uuid, p_status text)
returns boolean
language plpgsql security definer
set search_path = public
as $$
declare
  v_s    public.checkout_sessions;
  v_item jsonb;
begin
  if p_status not in ('cancelado','expirado') then
    raise exception 'Estado inválido';
  end if;
  select * into v_s from public.checkout_sessions where id = p_id for update;
  if not found or v_s.status <> 'pendiente' then
    return false;
  end if;
  for v_item in select e from jsonb_array_elements(v_s.items) e order by (e->>'id')::bigint loop
    update public.products set stock = stock + (v_item->>'qty')::integer where id = (v_item->>'id')::bigint;
  end loop;
  update public.checkout_sessions set status = p_status, updated_at = now() where id = p_id;
  return true;
end;
$$;

-- Libera los pagos abandonados. Se da un margen de 15 minutos sobre el
-- vencimiento para que un pago hecho al último minuto todavía llegue.
create or replace function public.checkout_expire()
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_n  integer := 0;
begin
  for v_id in
    select id from public.checkout_sessions
     where status = 'pendiente' and expires_at < now() - interval '15 minutes'
     order by expires_at limit 50
     for update skip locked
  loop
    if public.checkout_release(v_id, 'expirado') then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end;
$$;

-- ---------- 4. INICIAR UN PAGO ----------
create or replace function public.checkout_start(p_customer jsonb, p_items jsonb, p_client text, p_minutes integer default 30)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_prep jsonb;
  v_s    public.checkout_sessions;
begin
  perform public.checkout_expire();
  if p_minutes is null or p_minutes not between 5 and 120 then
    raise exception 'Plazo inválido';
  end if;
  -- Evita que alguien reserve todo el stock abriendo muchos pagos
  if (select count(*) from public.checkout_sessions
       where client = coalesce(p_client,'') and status = 'pendiente') >= 3 then
    raise exception 'Tienes varios pagos sin terminar. Termina o cancela uno, o espera 30 minutos.';
  end if;
  v_prep := public.order_prepare(p_customer, p_items);
  insert into public.checkout_sessions (expires_at, customer, items, total, client)
  values (now() + make_interval(mins => p_minutes), v_prep->'customer', v_prep->'items',
          (v_prep->>'total')::numeric, coalesce(p_client,''))
  returning * into v_s;
  return jsonb_build_object('id', v_s.id, 'token', v_s.token, 'expires_at', v_s.expires_at,
                            'customer', v_s.customer, 'items', v_s.items, 'total', v_s.total);
end;
$$;

-- Guarda el enlace de pago de Mercado Pago
create or replace function public.checkout_attach(p_id uuid, p_preference_id text, p_url text)
returns void
language sql security definer
set search_path = public
as $$
  update public.checkout_sessions
     set preference_id = left(coalesce(p_preference_id,''), 120), checkout_url = left(coalesce(p_url,''), 500), updated_at = now()
   where id = p_id and status = 'pendiente';
$$;

-- Guarda el último estado del pago informado por Mercado Pago (rechazado, en proceso…)
create or replace function public.checkout_note_payment(p_id uuid, p_payment jsonb)
returns void
language sql security definer
set search_path = public
as $$
  update public.checkout_sessions set payment = coalesce(p_payment,'{}'::jsonb), updated_at = now()
   where id = p_id and status = 'pendiente';
$$;

-- ---------- 5. CONSULTAR ----------
-- Con p_token: solo devuelve la sesión si la llave coincide (cliente).
-- Sin p_token (null): uso interno del servidor al recibir avisos.
create or replace function public.checkout_get(p_id uuid, p_token uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_s public.checkout_sessions;
  v_o public.orders;
begin
  select * into v_s from public.checkout_sessions where id = p_id;
  if not found or (p_token is not null and v_s.token <> p_token) then
    return null;
  end if;
  if v_s.order_id is not null then
    select * into v_o from public.orders where id = v_s.order_id;
  end if;
  return jsonb_build_object(
    'id', v_s.id, 'status', v_s.status, 'total', v_s.total, 'expires_at', v_s.expires_at,
    'checkout_url', v_s.checkout_url, 'preference_id', v_s.preference_id, 'payment', v_s.payment,
    'items', v_s.items, 'customer', v_s.customer,
    'order', case when v_o.id is null then null else jsonb_build_object(
      'id', v_o.id, 'date', v_o.created_at, 'customer', v_o.customer, 'items', v_o.items,
      'total', v_o.total, 'status', v_o.status, 'token', v_o.access_token) end);
end;
$$;

-- ---------- 6. PAGO APROBADO: CREAR EL PEDIDO ----------
-- p_payment = {id, amount, currency, method, type, status, approved_at}
-- Es idempotente: si llega dos veces el mismo aviso, devuelve el mismo pedido.
create or replace function public.checkout_finish(p_id uuid, p_payment jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_s      public.checkout_sessions;
  v_item   jsonb;
  v_stock  integer;
  v_alert  boolean := false;
  v_pay    jsonb;
  v_id     text;
begin
  select * into v_s from public.checkout_sessions where id = p_id for update;
  if not found then
    raise exception 'Sesión de pago no encontrada';
  end if;
  if v_s.status = 'aprobado' then
    return public.checkout_get(p_id, null);
  end if;
  if coalesce(p_payment->>'status','') <> 'approved' then
    raise exception 'El pago no está aprobado';
  end if;
  if coalesce(p_payment->>'currency','') <> 'PEN'
     or abs(coalesce((p_payment->>'amount')::numeric, -1) - v_s.total) > 0.01 then
    raise exception 'El monto pagado no coincide con el pedido';
  end if;

  -- Si la reserva ya se había liberado (pago aprobado muy tarde), se vuelve a descontar
  if v_s.status in ('expirado','cancelado') then
    for v_item in select e from jsonb_array_elements(v_s.items) e order by (e->>'id')::bigint loop
      select stock into v_stock from public.products where id = (v_item->>'id')::bigint for update;
      if v_stock is null or v_stock < (v_item->>'qty')::integer then
        v_alert := true;
      end if;
      update public.products set stock = greatest(stock - (v_item->>'qty')::integer, 0)
       where id = (v_item->>'id')::bigint;
    end loop;
  end if;

  v_pay := jsonb_build_object(
    'provider', 'mercadopago',
    'id', left(coalesce(p_payment->>'id',''), 40),
    'method', left(coalesce(p_payment->>'method',''), 40),
    'type', left(coalesce(p_payment->>'type',''), 40),
    'approved_at', coalesce(p_payment->>'approved_at', now()::text),
    'stock_alert', v_alert);

  v_id := 'SG-' || to_char(now() at time zone 'America/Lima', 'YYYYMMDD') || '-' || nextval('public.orders_seq');
  insert into public.orders (id, customer, items, total)
  values (v_id, v_s.customer || jsonb_build_object('payment', v_pay), v_s.items, v_s.total);

  update public.checkout_sessions
     set status = 'aprobado', order_id = v_id, payment = p_payment, updated_at = now()
   where id = p_id;
  return public.checkout_get(p_id, null);
end;
$$;

-- ---------- 7. PERMISOS: solo el servidor ----------
revoke all on function public.checkout_release(uuid, text)                     from public, anon, authenticated;
revoke all on function public.checkout_expire()                                from public, anon, authenticated;
revoke all on function public.checkout_start(jsonb, jsonb, text, integer)       from public, anon, authenticated;
revoke all on function public.checkout_attach(uuid, text, text)                from public, anon, authenticated;
revoke all on function public.checkout_note_payment(uuid, jsonb)               from public, anon, authenticated;
revoke all on function public.checkout_get(uuid, uuid)                         from public, anon, authenticated;
revoke all on function public.checkout_finish(uuid, jsonb)                     from public, anon, authenticated;
grant execute on function public.checkout_start(jsonb, jsonb, text, integer), public.checkout_attach(uuid, text, text),
  public.checkout_note_payment(uuid, jsonb), public.checkout_get(uuid, uuid), public.checkout_finish(uuid, jsonb),
  public.checkout_release(uuid, text), public.checkout_expire() to service_role;
