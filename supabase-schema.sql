-- ============================================================================
-- SCHEMA DATABASE PER AGENDA ISTITUZIONALE (SUPABASE POSTGRESQL + STORAGE)
-- Eseguire questo script nell'SQL Editor del proprio progetto Supabase.
-- ============================================================================

-- 1. Tabella principale degli eventi istituzionali
create table if not exists public.institutional_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  data date not null,
  orario text not null default 'Non indicato',
  citta text not null default 'Non indicato',
  sede text not null default 'Non indicato',
  tipologia text not null default 'Incontro istituzionale',
  titolo text not null,
  descrizione text not null default 'Non indicato',
  organizzatore text not null default 'Non indicato',
  invito_specifico text not null default 'Non indicato',
  rsvp_testo text not null default '',
  rsvp_link text not null default '',
  rsvp_email text not null default '',
  locandina_nome text,
  locandina_mime text,
  locandina_path text,
  locandina_hash text,
  note_verifica text default '',
  ordine_manuale integer default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indici per ordinamento cronologico rapido e controllo duplicati
create index if not exists idx_events_data on public.institutional_events(data asc, orario asc);
create index if not exists idx_events_hash on public.institutional_events(locandina_hash);

-- Abilita Row Level Security (RLS) per accesso riservato agli utenti autenticati
alter table public.institutional_events enable row level security;

create policy "Utenti autenticati gestiscono tutti gli eventi istituzionali"
  on public.institutional_events
  for all
  to authenticated
  using (true)
  with check (true);

-- 2. Bucket Storage per archiviazione permanente delle locandine (>= 1 GB)
insert into storage.buckets (id, name, public)
values ('locandine', 'locandine', false)
on conflict (id) do nothing;

create policy "Utenti autenticati leggono locandine"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'locandine');

create policy "Utenti autenticati caricano locandine"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'locandine');

create policy "Utenti autenticati aggiornano locandine"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'locandine');

create policy "Utenti autenticati eliminano locandine"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'locandine');
