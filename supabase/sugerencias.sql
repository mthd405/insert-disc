-- LAS SUGERENCIAS DE DISCOS. Doc 15, C.
--
-- Proyecto de Supabase: insert-disc (jliwxeveancurieiivbt). Aplicado como migracion
-- "sugerencias"; este archivo es la copia legible.
--
-- Nadie lee ni escribe la tabla con la clave publica: tiene RLS prendido y ninguna
-- politica. Se escribe solo por la funcion `sugerir`, que solo puede llamar el rol de
-- servicio (la funcion de Vercel api/sugerir, con la clave secreta en sus variables
-- de entorno). Santi mira el ranking en el panel de Supabase: Table Editor > ranking.

create table public.sugerencias (
  id         bigint generated always as identity primary key,
  fecha      timestamptz not null default now(),
  -- el release group de MusicBrainz
  mbid       uuid not null,
  titulo     text not null,
  artista    text not null,
  anio       int,
  tapa_url   text,
  -- opcional, sin la arroba, para mencionar a quien lo sugirio cuando rote el batch
  usuario_x  text,
  -- el envio entero (1 a 3 discos) comparte este id
  envio      uuid not null,
  -- antispam: un id al azar que guarda el navegador, y el hash de la IP (la IP no se guarda)
  navegador  uuid not null,
  ip_hash    text not null
);

create index sugerencias_fecha on public.sugerencias (fecha desc);
create index sugerencias_navegador on public.sugerencias (navegador, fecha desc);
create index sugerencias_ip on public.sugerencias (ip_hash, fecha desc);
create index sugerencias_mbid on public.sugerencias (mbid);

alter table public.sugerencias enable row level security;
revoke all on public.sugerencias from anon, authenticated;

-- Un envio: de 1 a 3 discos, uno por navegador y por IP cada 24 h.
create function public.sugerir(
  p_navegador uuid,
  p_ip_hash   text,
  p_usuario   text,
  p_discos    jsonb
) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_envio uuid := gen_random_uuid();
  v_n     int := jsonb_array_length(p_discos);
begin
  if v_n < 1 or v_n > 3 then
    raise exception 'discos: de 1 a 3';
  end if;
  -- que dos envios simultaneos del mismo navegador no pasen los dos el control
  perform pg_advisory_xact_lock(hashtext(p_navegador::text));
  perform pg_advisory_xact_lock(hashtext(p_ip_hash));
  if exists (
    select 1 from public.sugerencias s
    where (s.navegador = p_navegador or s.ip_hash = p_ip_hash)
      and s.fecha > now() - interval '24 hours'
  ) then
    raise exception 'limite-24h';
  end if;
  insert into public.sugerencias (mbid, titulo, artista, anio, tapa_url, usuario_x, envio, navegador, ip_hash)
  select (d->>'mbid')::uuid, d->>'titulo', d->>'artista', nullif(d->>'anio', '')::int, d->>'tapa',
         nullif(p_usuario, ''), v_envio, p_navegador, p_ip_hash
  from jsonb_array_elements(p_discos) d;
  return v_envio;
end;
$$;

revoke all on function public.sugerir(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.sugerir(uuid, text, text, jsonb) to service_role;

-- El ranking para Santi: los mas sugeridos, cuantas veces y quienes.
create view public.ranking with (security_invoker = true) as
select
  mbid,
  max(titulo)                                              as titulo,
  max(artista)                                             as artista,
  max(anio)                                                as anio,
  max(tapa_url)                                            as tapa_url,
  count(distinct envio)                                    as veces,
  array_remove(array_agg(distinct usuario_x), null)        as usuarios_x,
  max(fecha)                                               as ultima
from public.sugerencias
group by mbid
order by veces desc, ultima desc;

revoke all on public.ranking from anon, authenticated;
