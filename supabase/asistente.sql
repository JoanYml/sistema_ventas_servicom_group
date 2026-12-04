-- ============================================================
--  Servicom Group · Límite de uso del asistente con IA
--  Ejecutar después de los demás scripts (es el número 9).
--  Es seguro ejecutarlo más de una vez.
--
--  api/asistente.mjs llama a assistant_allow con la clave privada
--  (service_role). Cuenta mensajes por visitante (una huella del IP,
--  no el IP) y en total por día, para no gastar créditos de IA de más.
--  Nadie desde el navegador puede leer ni llamar esto.
-- ============================================================

create table if not exists public.assistant_usage (
  key          text        not null,
  window_start timestamptz not null,
  count        integer     not null default 0,
  primary key (key, window_start)
);
alter table public.assistant_usage enable row level security;
revoke all on public.assistant_usage from anon, authenticated;

-- true si el mensaje se puede atender:
--   p_per_window mensajes por visitante cada p_window_minutes minutos
--   p_daily mensajes en total por día (hora de Perú)
create or replace function public.assistant_allow(
  p_key text, p_per_window integer default 20, p_window_minutes integer default 10, p_daily integer default 1500)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / (p_window_minutes * 60)) * (p_window_minutes * 60));
  v_day    timestamptz := date_trunc('day', now() at time zone 'America/Lima') at time zone 'America/Lima';
  v_mine   integer;
  v_total  integer;
begin
  if coalesce(p_key, '') !~ '^[0-9a-f]{16,64}$' then
    return false;
  end if;
  -- Limpieza ocasional de ventanas viejas
  if random() < 0.05 then
    delete from public.assistant_usage where window_start < now() - interval '3 days';
  end if;
  insert into public.assistant_usage as u (key, window_start, count) values (p_key, v_window, 1)
    on conflict (key, window_start) do update set count = u.count + 1
    returning count into v_mine;
  insert into public.assistant_usage as u (key, window_start, count) values ('total', v_day, 1)
    on conflict (key, window_start) do update set count = u.count + 1
    returning count into v_total;
  return v_mine <= p_per_window and v_total <= p_daily;
end;
$$;

revoke all on function public.assistant_allow(text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.assistant_allow(text, integer, integer, integer) to service_role;
