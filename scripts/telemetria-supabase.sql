-- Schema Supabase per le statistiche anonime di Tower Climb (Parte B5)
-- NON eseguire automaticamente: va applicato manualmente da Federico sul progetto Supabase.

create table if not exists public.eventi_telemetria (
  id bigserial primary key,
  ricevuto_il timestamptz not null default now(),
  versione text not null,
  nome text not null check (
    nome in (
      'apertura',
      'tutorial_passo',
      'partita_inizio',
      'partita_fine',
      'continua',
      'riprova',
      'baule_aperto',
      'acquisto',
      'condivisione',
      'errore'
    )
  ),
  dati jsonb not null default '{}'::jsonb check (pg_column_size(dati) < 4000)
);

-- Indici utili per le analisi temporali e per evento
create index if not exists idx_eventi_telemetria_nome_data
  on public.eventi_telemetria (nome, ricevuto_il desc);

-- Sicurezza: RLS attiva, il ruolo anon può SOLO inserire righe (nessuna lettura/modifica/cancellazione)
alter table public.eventi_telemetria enable row level security;

create policy "anon_solo_insert"
  on public.eventi_telemetria
  for insert
  to anon
  with check (true);

-- ============================================================================
-- Query di analisi pronte (da eseguire nella console SQL di Supabase)
-- ============================================================================

-- 1. Ritorno D1 e D7 (senza identificativi, tramite primaApertura e data dell'evento)
-- select
--   a0.giorno,
--   count(*) as nuovi_utenti,
--   round(100.0 * count(distinct d1.giorno) / nullif(count(*), 0), 1) as d1_pct
-- from (
--   select (ricevuto_il at time zone 'utc')::date as giorno
--   from public.eventi_telemetria
--   where nome = 'apertura' and (dati->>'primaApertura')::boolean = true
-- ) a0
-- left join lateral (
--   select 1 as ok
--   from public.eventi_telemetria e
--   where e.nome = 'apertura'
--     and (e.dati->>'primaAperturaDelGiorno')::boolean = true
--     and (e.dati->>'giorniDallaPrimaApertura')::int = 1
--     and (e.ricevuto_il at time zone 'utc')::date = a0.giorno + 1
-- ) d1 on true
-- group by a0.giorno
-- order by a0.giorno desc;
-- (Per D1/D7 esatti raggruppati per data di primaApertura:)
-- with aperture_giorno as (
--   select
--     (ricevuto_il at time zone 'utc')::date as giorno,
--     (dati->>'primaApertura')::boolean as prima,
--     (dati->>'primaAperturaDelGiorno')::boolean as prima_del_giorno,
--     (dati->>'giorniDallaPrimaApertura')::int as giorni_da_prima
--   from public.eventi_telemetria
--   where nome = 'apertura'
-- )
-- select
--   g0.giorno,
--   count(*) filter (where g0.prima) as coorte,
--   round(100.0 * count(*) filter (where g1.prima_del_giorno and g1.giorni_da_prima = 1) / nullif(count(*) filter (where g0.prima), 0), 1) as d1_pct,
--   round(100.0 * count(*) filter (where g7.prima_del_giorno and g7.giorni_da_prima = 7) / nullif(count(*) filter (where g0.prima), 0), 1) as d7_pct
-- from aperture_giorno g0
-- left join aperture_giorno g1 on g1.giorno = g0.giorno + 1
-- left join aperture_giorno g7 on g7.giorno = g0.giorno + 7
-- group by g0.giorno
-- order by g0.giorno desc;

-- 2. Durata media della partita (in secondi, escluse abbandonate)
-- select
--   dati->>'modalita' as modalita,
--   count(*) as partite,
--   round(avg((dati->>'durataS')::numeric), 1) as durata_media_s,
--   round(percentile_cont(0.5) within group (order by (dati->>'durataS')::numeric), 1) as mediana_s
-- from public.eventi_telemetria
-- where nome = 'partita_fine' and coalesce((dati->>'abbandonata')::boolean, false) = false
-- group by 1;

-- 3. Distribuzione delle quote di morte per bioma
-- select
--   dati->>'bioma' as bioma,
--   count(*) as morti,
--   round(avg((dati->>'metri')::numeric), 1) as metri_medi,
--   min((dati->>'metri')::int) as min_m,
--   max((dati->>'metri')::int) as max_m
-- from public.eventi_telemetria
-- where nome = 'partita_fine' and coalesce((dati->>'abbandonata')::boolean, false) = false
-- group by 1
-- order by metri_medi;

-- 4. Percentuale di morti per causa
-- select
--   dati->>'causa' as causa,
--   count(*) as totale,
--   round(100.0 * count(*) / sum(count(*)) over (), 1) as pct
-- from public.eventi_telemetria
-- where nome = 'partita_fine'
-- group by 1
-- order by totale desc;

-- 5. Tasso di "riprova" (riprova rispetto alle partite finite)
-- select
--   count(*) filter (where nome = 'partita_fine') as partite_finite,
--   count(*) filter (where nome = 'riprova') as riprove,
--   round(100.0 * count(*) filter (where nome = 'riprova') / nullif(count(*) filter (where nome = 'partita_fine'), 0), 1) as tasso_riprova_pct,
--   round(avg((dati->>'msDallaMorte')::numeric) filter (where nome = 'riprova'), 0) as ms_medi_dalla_morte
-- from public.eventi_telemetria
-- where nome in ('partita_fine', 'riprova');
