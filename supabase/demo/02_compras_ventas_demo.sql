-- ============================================================
--  Servicom Group · Datos de demostración: un año de ventas y compras
--  (complementa 01_ventas_demo.sql)
--
--  Ejecutar COMPLETO en Supabase → SQL Editor → Run, después de
--  05_ventas_contabilidad.sql. Se puede ejecutar más de una vez: no duplica nada.
--
--  Ventas: pedidos DEMO-VENTA-0121 en adelante, del 4/12/2025 al 4/12/2026,
--   con temporadas de Perú (campaña escolar, gratificaciones, Cyber,
--   Navidad), más ventas los sábados y un crecimiento a lo largo del año.
--   Completa los días que 01_ventas_demo.sql dejó vacíos. Clientes ficticios.
--   No descuenta stock (son ventas históricas de ejemplo).
--   Sus ingresos se registran solos en Contabilidad, como cualquier pedido.
--
--  Compras: asientos DEMO-COMPRA-0001 en adelante, una reposición
--   quincenal por proveedor ficticio, por un costo cercano al 70 % de lo
--   vendido de sus categorías, pagadas desde Bancos a Inventario al costo.
--
--  Contabilidad: capital inicial, costo de ventas mensual, gastos de
--   alquiler, servicios y sueldos por sucursal y depósitos de caja al banco.
--
--  Todo lleva el prefijo DEMO para poder reconocerlo o quitarlo después.
-- ============================================================
begin;

do $demo$
declare
  v_from     constant date := date '2025-12-04';
  v_to       date := least(date '2026-12-04', (now() at time zone 'America/Lima')::date);
  v_today    date := (now() at time zone 'America/Lima')::date;
  v_catalog  jsonb;
  v_weights  integer[];
  v_wsum     integer;
  v_envio    jsonb;
  v_recojo   jsonb;
  v_threshold numeric := coalesce((select free_shipping_threshold from public.store_settings where id), 150);
  v_seq      integer;
  v_day      date;
  v_existing integer;
  v_target   numeric;
  v_n        integer;
  v_k        integer;
  v_j        integer;
  v_r        integer;
  v_pick     integer;
  v_acc      integer;
  v_idx      integer;
  v_p        jsonb;
  v_lines    integer;
  v_qty      integer;
  v_items    jsonb;
  v_ids      bigint[];
  v_sub      numeric(10,2);
  v_ship     numeric(10,2);
  v_opt      jsonb;
  v_method   text;
  v_status   text;
  v_age      integer;
  v_at       timestamptz;
  v_cli      integer;
  v_added    integer := 0;
  v_purch    integer := 0;
  v_rows     integer;
  -- compras
  v_period   date;
  v_end      date;
  v_branches uuid[];
  v_sup      record;
  v_amount   numeric(14,2);
  v_ref      text;
  v_journal  uuid;
  v_pn       integer := 0;
begin
  if to_regclass('public.finance_order_sales') is null then
    raise exception 'Ejecuta primero supabase/05_ventas_contabilidad.sql.';
  end if;
  perform pg_advisory_xact_lock(hashtext('servicom_demo_compras_ventas_v1')::bigint);

  -- Catálogo activo (sin productos de prueba de menos de S/ 10)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'price',price,'category',category) order by id),'[]')
    into v_catalog from public.products where active and price >= 10;
  if jsonb_array_length(v_catalog) = 0 then
    raise exception 'Registra productos activos antes de cargar la demostración.';
  end if;
  -- Los accesorios baratos se venden más que las laptops
  select array_agg(case when (e->>'price')::numeric < 150 then 22
                        when (e->>'price')::numeric < 400 then 12
                        when (e->>'price')::numeric < 1000 then 7
                        else 5 end order by ord)
    into v_weights from jsonb_array_elements(v_catalog) with ordinality as t(e, ord);
  select sum(x) into v_wsum from unnest(v_weights) x;

  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'price',price,'detail',detail) order by sort),'[]')
    into v_envio from public.delivery_options where kind = 'envio' and active;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'price',price,'detail',detail) order by sort),'[]')
    into v_recojo from public.delivery_options where kind = 'recojo' and active;

  -- Numeración: continúa después del último DEMO-VENTA
  select coalesce(max(substring(id from '^DEMO-VENTA-([0-9]+)$')::integer), 120) into v_seq
    from public.orders where id ~ '^DEMO-VENTA-[0-9]+$';
  v_seq := greatest(v_seq, 120);

  -- ---------- VENTAS ----------
  v_day := v_from;
  while v_day <= v_to loop
    -- Si este día ya se cargó con este script, no se vuelve a tocar
    if not exists (select 1 from public.orders where id like 'DEMO-VENTA-%'
                     and customer->>'demo_batch' = 'anual-2026'
                     and (created_at at time zone 'America/Lima')::date = v_day) then
      v_target := 1.25
        * (array[0.85,1.30,1.40,0.90,1.00,0.90,1.30,0.95,0.90,1.00,1.25,1.55])[extract(month from v_day)::int]
        * (array[0.70,0.95,0.95,1.00,1.05,1.20,1.40])[extract(isodow from v_day)::int]
        * (0.80 + 0.40 * (v_day - v_from)::numeric / greatest(v_to - v_from, 1));
      -- Ruido estable (siempre igual para el mismo día)
      v_r := abs(hashtext('dia-' || v_day::text)) % 1000;
      v_n := floor(v_target + v_r / 1000.0 * 1.2 - 0.35)::int;
      select count(*) into v_existing from public.orders
       where (created_at at time zone 'America/Lima')::date = v_day;
      v_n := greatest(v_n - v_existing, 0);

      for v_k in 1..v_n loop
        v_items := '[]'::jsonb; v_ids := '{}'; v_sub := 0;
        v_r := abs(hashtext(v_day::text || '-' || v_k));
        v_lines := case when v_r % 10 < 6 then 1 when v_r % 10 < 9 then 2 else 3 end;
        for v_j in 1..v_lines loop
          -- Producto según su peso (también estable)
          v_pick := abs(hashtext(v_day::text || '-' || v_k || '-' || v_j)) % v_wsum;
          v_acc := 0; v_idx := 0;
          loop
            v_idx := v_idx + 1;
            v_acc := v_acc + v_weights[v_idx];
            exit when v_pick < v_acc or v_idx >= array_length(v_weights, 1);
          end loop;
          v_p := v_catalog -> (v_idx - 1);
          -- Campaña escolar: más laptops en febrero y marzo
          if extract(month from v_day) in (2,3) and v_j = 1 and abs(hashtext('esc-' || v_day || v_k)) % 4 = 0 then
            select e into v_p from jsonb_array_elements(v_catalog) e
             where e->>'category' = 'Laptops' order by (e->>'id')::bigint
             offset (abs(hashtext('lap-' || v_day || v_k)) % greatest((select count(*) from jsonb_array_elements(v_catalog) e2 where e2->>'category'='Laptops'),1)) limit 1;
            v_p := coalesce(v_p, v_catalog -> (v_idx - 1));
          end if;
          continue when (v_p->>'id')::bigint = any(v_ids);
          v_ids := v_ids || (v_p->>'id')::bigint;
          v_qty := case when (v_p->>'price')::numeric < 200 and abs(hashtext('q-' || v_day || v_k || v_j)) % 4 = 0 then 2 else 1 end;
          v_items := v_items || jsonb_build_object('id', (v_p->>'id')::bigint, 'name', v_p->>'name', 'price', (v_p->>'price')::numeric, 'qty', v_qty);
          v_sub := v_sub + (v_p->>'price')::numeric * v_qty;
        end loop;

        -- Entrega: 6 de cada 10 envíos a domicilio
        v_r := abs(hashtext('ent-' || v_day || v_k));
        if v_r % 10 < 6 and jsonb_array_length(v_envio) > 0 then
          v_method := 'envio';
          v_opt := v_envio -> (v_r % jsonb_array_length(v_envio));
          v_ship := case when v_sub >= v_threshold then 0 else (v_opt->>'price')::numeric end;
        elsif jsonb_array_length(v_recojo) > 0 then
          v_method := 'recojo';
          v_opt := v_recojo -> (v_r % jsonb_array_length(v_recojo));
          v_ship := 0;
        else
          v_method := 'envio';
          v_opt := jsonb_build_object('id', null, 'name', 'Chimbote', 'price', 0, 'detail', '');
          v_ship := 0;
        end if;

        v_age := v_today - v_day;
        v_status := case when v_age >= 7 then 'Entregado'
                         when v_age >= 3 then (array['Enviando','Entregado'])[1 + v_k % 2]
                         when v_age >= 1 then (array['Despachando','Enviando'])[1 + v_k % 2]
                         else 'Confirmado' end;
        v_at := least(((v_day + make_time(9 + abs(hashtext('h-' || v_day || v_k)) % 12, abs(hashtext('m-' || v_day || v_k)) % 60, 0)) at time zone 'America/Lima'), now());
        v_cli := 1 + abs(hashtext('c-' || v_day || v_k)) % 40;

        v_seq := v_seq + 1;
        insert into public.orders (id, created_at, customer, items, total, status)
        values ('DEMO-VENTA-' || lpad(v_seq::text, 4, '0'), v_at,
          jsonb_build_object(
            'name', 'Cliente de demostración ' || lpad(v_cli::text, 2, '0'),
            'dni', '00000000', 'phone', '000000000',
            'email', 'cliente-demo-' || v_cli || '@example.invalid',
            'address', case when v_method = 'envio' then 'Dirección ficticia de demostración' else (v_opt->>'name') end,
            'district', case when v_method = 'envio' then v_opt->>'name' else '' end,
            'reference', '',
            'delivery', jsonb_build_object('method', v_method, 'option_id', v_opt->'id', 'option', v_opt->>'name', 'detail', coalesce(v_opt->>'detail',''), 'cost', v_ship),
            'receipt', jsonb_build_object('type', 'boleta'),
            'subtotal', v_sub,
            'demo_batch', 'anual-2026'),
          v_items, v_sub + v_ship, v_status)
        on conflict (id) do nothing;
        get diagnostics v_rows = row_count;
        v_added := v_added + v_rows;
      end loop;
    end if;
    v_day := v_day + 1;
  end loop;

  -- ---------- COMPRAS ----------
  select array_agg(id order by name) into v_branches from public.branches where active;
  v_period := date '2025-12-01';
  while v_period <= v_to loop
    v_end := least(v_period + 13, v_to);
    for v_sup in
      select * from (values
        (1, 'Mayorista Andina de Cómputo SAC',      array['Laptops','Monitores','Impresoras'],   'laptops, monitores e impresoras'),
        (2, 'Distribuidora TecnoNorte SAC',         array['Periféricos','Accesorios'],           'periféricos y accesorios'),
        (3, 'Importaciones Pacífico Digital EIRL',  array['Almacenamiento','Redes','Audio'],     'almacenamiento, redes y audio')
      ) as s(n, supplier, categories, label)
    loop
      v_pn := v_pn + 1;
      v_ref := 'DEMO-COMPRA-' || lpad(v_pn::text, 4, '0');
      continue when exists (select 1 from public.finance_journals where reference = v_ref);
      -- Costo ≈ 68–74 % de lo vendido de esas categorías en la quincena
      select coalesce(sum((i->>'price')::numeric * (i->>'qty')::int), 0) into v_amount
        from public.orders o, jsonb_array_elements(o.items) i
        join public.products p on p.id = (i->>'id')::bigint
       where (o.created_at at time zone 'America/Lima')::date between v_period and v_end
         and p.category = any(v_sup.categories);
      v_amount := round(v_amount * (0.68 + (abs(hashtext(v_ref)) % 7) / 100.0), 2);
      -- La primera compra arma el stock inicial
      if v_period = date '2025-12-01' then v_amount := round(v_amount + 4000 + v_sup.n * 1500, 2); end if;
      continue when v_amount < 50;
      v_journal := public.finance_write_entry(
        v_branches[1 + (v_pn % greatest(array_length(v_branches, 1), 1))],
        least(v_period + (abs(hashtext('d-' || v_ref)) % 4), v_to),
        left('Compra · ' || v_sup.supplier || ' · Reposición de ' || v_sup.label || ' (demostración)', 240),
        v_ref,
        jsonb_build_array(
          jsonb_build_object('account_code', '1400', 'debit', v_amount, 'credit', 0),
          jsonb_build_object('account_code', '1100', 'debit', 0, 'credit', v_amount)),
        md5('servicom-demo-compra-' || v_ref)::uuid,
        null);
      update public.finance_journals set source = 'purchase' where id = v_journal;
      v_purch := v_purch + 1;
    end loop;
    v_period := v_period + 14;
  end loop;

  raise notice 'Demostración: % ventas y % compras nuevas.', v_added, v_purch;
end;
$demo$;

-- ---------- COSTO DE VENTAS, GASTOS Y BANCOS ----------
-- Completa la contabilidad de la demostración:
--  · Capital inicial depositado en Bancos (DEMO-CAPITAL).
--  · Costo de ventas mensual: pasa de Inventario a Costo de ventas el 68 %
--    de lo vendido en el mes (DEMO-COSTO-AAAA-MM). El mes en curso se
--    registra hasta el día de la carga.
--  · Gastos mensuales por sucursal, pagados desde Bancos: alquiler (día 1),
--    luz/agua/internet (día 15) y sueldos (fin de mes) (DEMO-GASTO-…).
--  · Depósito mensual de Caja a Bancos del 95 % de lo vendido (DEMO-DEPOSITO-AAAA-MM).
do $demo2$
declare
  v_to       date := least(date '2026-12-04', (now() at time zone 'America/Lima')::date);
  v_month    date;
  v_last     date;
  v_date     date;
  v_amount   numeric(14,2);
  v_ref      text;
  v_b        record;
  v_g        record;
  v_written  integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('servicom_demo_compras_ventas_v1')::bigint);

  if not exists (select 1 from public.finance_journals where reference = 'DEMO-CAPITAL') then
    perform public.finance_write_entry(null, date '2025-12-01', 'Aporte de capital inicial (demostración)', 'DEMO-CAPITAL',
      jsonb_build_array(jsonb_build_object('account_code','1100','debit',80000,'credit',0),
                        jsonb_build_object('account_code','3000','debit',0,'credit',80000)),
      md5('servicom-demo-capital')::uuid, null);
    v_written := v_written + 1;
  end if;

  v_month := date '2025-12-01';
  while v_month <= v_to loop
    v_last := least((v_month + interval '1 month' - interval '1 day')::date, v_to);

    -- Costo de la mercadería vendida en el mes
    v_ref := 'DEMO-COSTO-' || to_char(v_month, 'YYYY-MM');
    if not exists (select 1 from public.finance_journals where reference = v_ref) then
      select round(coalesce(sum((i->>'price')::numeric * (i->>'qty')::int), 0) * 0.68, 2) into v_amount
        from public.orders o, jsonb_array_elements(o.items) i
       where (o.created_at at time zone 'America/Lima')::date between v_month and v_last
         and (i->>'price')::numeric >= 10;
      if v_amount > 0 then
        perform public.finance_write_entry(null, v_last,
          'Costo de la mercadería vendida · ' || to_char(v_month, 'MM/YYYY') || ' (demostración)', v_ref,
          jsonb_build_array(jsonb_build_object('account_code','5000','debit',v_amount,'credit',0),
                            jsonb_build_object('account_code','1400','debit',0,'credit',v_amount)),
          md5('servicom-demo-' || v_ref)::uuid, null);
        v_written := v_written + 1;
      end if;
    end if;

    -- Gastos por sucursal
    for v_b in select id, name, row_number() over (order by name) as n from public.branches where active loop
      for v_g in select * from (values
          ('ALQ', '5200', 'Alquiler del local',  0,  case when v_b.n = 1 then 1200 else 1000 end),
          ('SRV', '5300', 'Luz, agua e internet', 14, 250 + (abs(hashtext('srv' || v_month || v_b.n)) % 120)),
          ('PER', '5100', 'Sueldos del personal', 27, case when v_b.n = 1 then 2200 else 1900 end)
        ) as g(code, account, label, day_offset, amount)
      loop
        v_date := v_month + v_g.day_offset;
        continue when v_date > v_to;
        v_ref := 'DEMO-GASTO-' || to_char(v_month, 'YYYY-MM') || '-' || v_g.code || v_b.n;
        continue when exists (select 1 from public.finance_journals where reference = v_ref);
        perform public.finance_write_entry(v_b.id, v_date,
          v_g.label || ' · ' || v_b.name || ' · ' || to_char(v_month, 'MM/YYYY') || ' (demostración)', v_ref,
          jsonb_build_array(jsonb_build_object('account_code', v_g.account, 'debit', v_g.amount::numeric, 'credit', 0),
                            jsonb_build_object('account_code', '1100', 'debit', 0, 'credit', v_g.amount::numeric)),
          md5('servicom-demo-' || v_ref)::uuid, null);
        v_written := v_written + 1;
      end loop;
    end loop;

    -- Depósito de ventas en efectivo (último día del mes)
    v_date := (v_month + interval '1 month' - interval '1 day')::date;
    v_ref := 'DEMO-DEPOSITO-' || to_char(v_month, 'YYYY-MM');
    if v_date <= v_to and not exists (select 1 from public.finance_journals where reference = v_ref) then
      select round(coalesce(sum(total), 0) * 0.95, 2) into v_amount from public.orders
       where (created_at at time zone 'America/Lima')::date between v_month and v_date;
      if v_amount > 0 then
        perform public.finance_write_entry(null, v_date, 'Depósito de ventas en efectivo al banco · ' || to_char(v_month, 'MM/YYYY') || ' (demostración)', v_ref,
          jsonb_build_array(jsonb_build_object('account_code','1100','debit',v_amount,'credit',0),
                            jsonb_build_object('account_code','1000','debit',0,'credit',v_amount)),
          md5('servicom-demo-' || v_ref)::uuid, null);
        v_written := v_written + 1;
      end if;
    end if;
    v_month := (v_month + interval '1 month')::date;
  end loop;

  raise notice 'Demostración: % asientos de costo, gastos y bancos.', v_written;
end;
$demo2$;

commit;

-- Resumen
select
  (select count(*) from public.orders where id like 'DEMO-VENTA-%') as ventas_demo,
  (select min((created_at at time zone 'America/Lima')::date) from public.orders where id like 'DEMO-VENTA-%') as desde,
  (select max((created_at at time zone 'America/Lima')::date) from public.orders where id like 'DEMO-VENTA-%') as hasta,
  (select sum(total) from public.orders where id like 'DEMO-VENTA-%') as importe_ventas,
  (select count(*) from public.finance_journals where reference like 'DEMO-COMPRA-%') as compras_demo,
  (select sum(l.debit) from public.finance_journals j join public.finance_lines l on l.journal_id = j.id
     where j.reference like 'DEMO-COMPRA-%') as importe_compras,
  (select count(*) from public.finance_journals where reference ~ '^DEMO-(COSTO|GASTO|DEPOSITO|CAPITAL)') as asientos_costo_gasto_banco;
