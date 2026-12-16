-- Secret Santa: storage-bucket version. Run once in the mybnb project's SQL editor.
-- Replaces the old Postgres-tables schema (secret_santa.sql): every party is now one
-- JSON file in a public Storage bucket, read/written directly by the browser.
-- No access control: anyone with the bucket name can list/read/write any party file.
-- That's fine for this app, since nothing here is meant to be hardened against
-- strangers finding the project's keys, but know that's the tradeoff.

insert into storage.buckets (id, name, public)
values ('secret-santa', 'secret-santa', true)
on conflict (id) do update set public = true;

drop policy if exists "secret-santa anon read" on storage.objects;
drop policy if exists "secret-santa anon write" on storage.objects;
drop policy if exists "secret-santa anon update" on storage.objects;
drop policy if exists "secret-santa anon delete" on storage.objects;

create policy "secret-santa anon read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'secret-santa');

create policy "secret-santa anon write" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'secret-santa');

create policy "secret-santa anon update" on storage.objects
  for update to anon, authenticated
  using (bucket_id = 'secret-santa')
  with check (bucket_id = 'secret-santa');

create policy "secret-santa anon delete" on storage.objects
  for delete to anon, authenticated
  using (bucket_id = 'secret-santa');
