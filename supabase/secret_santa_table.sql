-- Secret Santa: jsonb-table version. Run once in the project's SQL editor.
-- Replaces the Storage-bucket version (secret_santa_bucket.sql): every party is now
-- one row in a plain table, with the same JSON shape as before kept in a jsonb column,
-- read/written directly by the browser via PostgREST instead of the Storage API.
-- No access control: anyone with the project's URL/key can read or write any row.
-- That's fine for this app, since nothing here is meant to be hardened against
-- strangers finding the project's keys, but know that's the tradeoff.

create table if not exists public.secret_santa_parties (
  id uuid primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.secret_santa_parties enable row level security;

drop policy if exists "secret-santa parties anon read" on public.secret_santa_parties;
drop policy if exists "secret-santa parties anon write" on public.secret_santa_parties;
drop policy if exists "secret-santa parties anon update" on public.secret_santa_parties;
drop policy if exists "secret-santa parties anon delete" on public.secret_santa_parties;

create policy "secret-santa parties anon read" on public.secret_santa_parties
  for select to anon, authenticated
  using (true);

create policy "secret-santa parties anon write" on public.secret_santa_parties
  for insert to anon, authenticated
  with check (true);

create policy "secret-santa parties anon update" on public.secret_santa_parties
  for update to anon, authenticated
  using (true)
  with check (true);

create policy "secret-santa parties anon delete" on public.secret_santa_parties
  for delete to anon, authenticated
  using (true);
