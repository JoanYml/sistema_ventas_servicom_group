-- ============================================================
--  Servicom Group · Reporte del dashboard por rango de fechas
--  Ejecutar después de los demás scripts (es el número 8).
--  Es seguro ejecutarlo más de una vez. Solo lee datos.
--
--  get_dashboard_report(desde, hasta) devuelve todo lo que muestra
--  el dashboard: ventas y compras del rango y del período anterior
--  de igual duración, serie diaria, productos, estados, historial
--  para el pronóstico, ventas recientes por producto (reposición)
--  e inventario. Fechas en hora de Perú.
-- ============================================================

create or replace function public.get_dashboard_report(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_today      date := (now() at time zone 'America/Lima')::date;
  v_days       integer;
  v_prev_from  date;
  v_prev_to    date;
  v_is_owner   boolean := public.get_my_staff_role() = 'admin';
  v_series     jsonb;
  v_prev       jsonb;
  v_statuses   jsonb;
  v_products   jsonb;
  v_history    jsonb;
  v_velocity   jsonb;
  v_pweeks     jsonb;
  v_pmonth     jsonb;
  v_recent     jsonb := '[]'::jsonb;
  v_purchases  jsonb := '[]'::jsonb;
  v_prev_purch numeric := 0;
  v_purch_by   jsonb := '[]'::jsonb;
  v_inventory  jsonb;
  v_low        jsonb;
  v_categories jsonb;
  v_has_finance boolean := to_regclass('public.finance_journals') is not null;
begin
  if not public.staff_can('dashboard') then
    raise exception 'Tu rol no tiene permiso para este apartado.';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Elige una fecha inicial anterior o igual a la final.';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'El rango puede ser de hasta diez años.';
  end if;

  v_days      := p_to - p_from + 1;
  v_prev_to   := p_from - 1;
  v_prev_from := p_from - v_days;

  -- Ventas por día del rango (incluye días sin ventas)
  select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(o.count,0), 'total', coalesce(o.total,0),
           'units', coalesce(o.units,0), 'shipping', coalesce(o.shipping,0)) order by d.day), '[]'::jsonb)
    into v_series
  from generate_series(p_from, p_to, interval '1 day') as d(day)
  left join (
    select (created_at at time zone 'America/Lima')::date as day, count(*) as count, sum(total) as total,
           sum((select coalesce(sum((i->>'qty')::numeric),0) from jsonb_array_elements(items) i)) as units,
           sum(coalesce((customer#>>'{delivery,cost}')::numeric,0)) as shipping
    from public.orders
    where created_at <= now() and (created_at at time zone 'America/Lima')::date between p_from and p_to
    group by 1
  ) o on o.day = d.day::date;

  -- Período anterior de igual duración (para comparar)
  select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(o.count,0), 'total', coalesce(o.total,0),
           'units', coalesce(o.units,0)) order by d.day), '[]'::jsonb)
    into v_prev
  from generate_series(v_prev_from, v_prev_to, interval '1 day') as d(day)
  left join (
    select (created_at at time zone 'America/Lima')::date as day, count(*) as count, sum(total) as total,
           sum((select coalesce(sum((i->>'qty')::numeric),0) from jsonb_array_elements(items) i)) as units
    from public.orders
    where (created_at at time zone 'America/Lima')::date between v_prev_from and v_prev_to
    group by 1
  ) o on o.day = d.day::date;

  -- Pedidos por estado en el rango
  select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'count', coalesce(o.count,0)) order by s.position), '[]'::jsonb)
    into v_statuses
  from (values ('Confirmado',1),('Despachando',2),('Enviando',3),('Entregado',4)) s(name, position)
  left join (
    select status, count(*) as count from public.orders
    where created_at <= now() and (created_at at time zone 'America/Lima')::date between p_from and p_to
    group by status
  ) o on o.status = s.name;

  -- Ventas por producto en el rango (con la categoría actual del catálogo)
  select coalesce(jsonb_agg(to_jsonb(q) order by q.qty desc, q.revenue desc, q.name), '[]'::jsonb)
    into v_products
  from (
    select coalesce(item->>'id', item->>'name') as key,
           max(p.id) as id,
           coalesce(max(p.name), (array_agg(item->>'name' order by o.created_at desc))[1], 'Producto sin nombre') as name,
           coalesce(nullif(max(p.category),''), 'Sin categoría') as category,
           sum((item->>'qty')::numeric) as qty,
           sum((item->>'qty')::numeric * (item->>'price')::numeric) as revenue,
           count(distinct o.id) as orders
    from public.orders o
    cross join lateral jsonb_array_elements(o.items) item
    left join public.products p on p.id::text = item->>'id'
    where o.created_at <= now() and (o.created_at at time zone 'America/Lima')::date between p_from and p_to
    group by 1
    order by qty desc, revenue desc
    limit 100
  ) q;

  -- Historial de 365 días hasta hoy (para el pronóstico; no depende del rango)
  select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'count', coalesce(o.count,0), 'total', coalesce(o.total,0)) order by d.day), '[]'::jsonb)
    into v_history
  from generate_series(v_today - 364, v_today, interval '1 day') as d(day)
  left join (
    select (created_at at time zone 'America/Lima')::date as day, count(*) as count, sum(total) as total
    from public.orders
    where created_at <= now() and (created_at at time zone 'America/Lima')::date >= v_today - 364
    group by 1
  ) o on o.day = d.day::date;

  -- Unidades vendidas por producto en los últimos 30 y 90 días (reposición)
  select coalesce(jsonb_agg(to_jsonb(q) order by q.name), '[]'::jsonb)
    into v_velocity
  from (
    select p.id, p.name, coalesce(nullif(p.category,''),'Sin categoría') as category, p.stock, p.price, p.active,
           coalesce(sum((i->>'qty')::numeric) filter (where (o.created_at at time zone 'America/Lima')::date > v_today - 30), 0) as units30,
           coalesce(sum((i->>'qty')::numeric), 0) as units90
    from public.products p
    left join (public.orders o cross join lateral jsonb_array_elements(o.items) i)
      on i->>'id' = p.id::text and o.created_at <= now() and (o.created_at at time zone 'America/Lima')::date > v_today - 90
    group by p.id
  ) q;

  -- Ventas semanales por producto del último año (para filtrar el pronóstico).
  -- w = 0 es la semana más antigua y w = 51 la que termina hoy.
  select coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb)
    into v_pweeks
  from (
    select coalesce(i->>'id', 'n:' || (i->>'name')) as id,
           51 - ((v_today - (o.created_at at time zone 'America/Lima')::date) / 7) as w,
           max(i->>'name') as name,
           sum((i->>'qty')::numeric * (i->>'price')::numeric) as revenue,
           sum((i->>'qty')::numeric) as units
    from public.orders o cross join lateral jsonb_array_elements(o.items) i
    where o.created_at <= now() and (o.created_at at time zone 'America/Lima')::date > v_today - 364
    group by 1, 2
  ) q;

  -- Lo vendido por producto en lo que va del mes (cierre estimado del mes)
  select coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb)
    into v_pmonth
  from (
    select coalesce(i->>'id', 'n:' || (i->>'name')) as id,
           max(i->>'name') as name,
           sum((i->>'qty')::numeric * (i->>'price')::numeric) as revenue,
           sum((i->>'qty')::numeric) as units
    from public.orders o cross join lateral jsonb_array_elements(o.items) i
    where o.created_at <= now() and (o.created_at at time zone 'America/Lima')::date >= date_trunc('month', v_today)::date
    group by 1
  ) q;

  -- Últimos pedidos del rango: solo el dueño ve nombres de clientes
  if v_is_owner then
    select coalesce(jsonb_agg(to_jsonb(q) order by q.date desc), '[]'::jsonb) into v_recent
    from (
      select id, created_at as date, total, status, customer->>'name' as customer
      from public.orders
      where created_at <= now() and (created_at at time zone 'America/Lima')::date between p_from and p_to
      order by created_at desc limit 5
    ) q;
  end if;

  -- Compras a proveedores registradas en Contabilidad (sin las anuladas)
  if v_has_finance then
    execute $q$
      select
        coalesce((select jsonb_agg(jsonb_build_object('day', day, 'total', total) order by day) from (
          select j.entry_date as day, sum(l.debit) as total
          from public.finance_journals j join public.finance_lines l on l.journal_id = j.id
          where j.source = 'purchase' and j.reversed_by is null and j.entry_date between $1 and $2
          group by 1) d), '[]'::jsonb),
        coalesce((select sum(l.debit)
          from public.finance_journals j join public.finance_lines l on l.journal_id = j.id
          where j.source = 'purchase' and j.reversed_by is null and j.entry_date between $3 and $4), 0),
        coalesce((select jsonb_agg(jsonb_build_object('account', name, 'total', total) order by total desc) from (
          select a.name, sum(l.debit) as total
          from public.finance_journals j join public.finance_lines l on l.journal_id = j.id
          join public.finance_accounts a on a.code = l.account_code
          where j.source = 'purchase' and j.reversed_by is null and j.entry_date between $1 and $2 and l.debit > 0
          group by a.name) b), '[]'::jsonb)
    $q$ into v_purchases, v_prev_purch, v_purch_by using p_from, p_to, v_prev_from, v_prev_to;
  end if;

  -- Inventario actual
  select jsonb_build_object('productCount', count(*), 'active', count(*) filter (where active),
           'units', coalesce(sum(stock),0), 'inventoryValue', coalesce(sum(stock*price),0))
    into v_inventory from public.products;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.stock, q.name), '[]'::jsonb) into v_low
  from (select id, name, category, stock, active from public.products where stock <= 10) q;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.stock desc, q.name), '[]'::jsonb) into v_categories
  from (select coalesce(nullif(category,''),'Sin categoría') as name, count(*) as count, sum(stock) as stock
        from public.products group by 1) q;

  return jsonb_build_object(
    'from', p_from, 'to', p_to, 'days', v_days, 'today', v_today,
    'prevFrom', v_prev_from, 'prevTo', v_prev_to,
    'series', v_series, 'previous', v_prev, 'statuses', v_statuses, 'products', v_products,
    'history', v_history, 'velocity', v_velocity, 'productWeeks', v_pweeks, 'productMonth', v_pmonth, 'recent', v_recent, 'owner', v_is_owner,
    'purchases', v_purchases, 'previousPurchases', v_prev_purch, 'purchasesByAccount', v_purch_by,
    'financeInstalled', v_has_finance,
    'inventory', v_inventory, 'lowStock', v_low, 'categories', v_categories,
    'pending', (select count(*) from public.orders where status <> 'Entregado')
  );
end;
$$;

revoke all on function public.get_dashboard_report(date, date) from public, anon, authenticated;
grant execute on function public.get_dashboard_report(date, date) to authenticated;
notify pgrst, 'reload schema';
