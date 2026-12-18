-- Jalankan SQL ini di Supabase -> SQL Editor -> New query
create table if not exists public.cashback_state (
  id text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.cashback_state enable row level security;

drop policy if exists "Allow anon all" on public.cashback_state;
create policy "Allow anon all"
  on public.cashback_state
  for all
  to anon
  using (true)
  with check (true);
