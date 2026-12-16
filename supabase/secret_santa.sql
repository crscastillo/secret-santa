-- Secret Santa: new isolated schema. Run once in the Supabase SQL editor.
-- Tables live in schema "secret_santa" (RLS on, no direct access for the API roles).
-- The browser only calls the ss_* functions below, which expose just what each caller may see.

create schema if not exists secret_santa;
revoke all on schema secret_santa from public, anon, authenticated;

create table if not exists secret_santa.events (
  id uuid primary key default gen_random_uuid(),
  admin_token uuid not null default gen_random_uuid(),
  name text not null default '',
  budget text not null default '',
  drawn_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists secret_santa.participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references secret_santa.events(id) on delete cascade,
  name text not null,
  token uuid not null unique default gen_random_uuid(),
  receiver_id uuid references secret_santa.participants(id),
  created_at timestamptz not null default now()
);
create unique index if not exists participants_event_name_uq
  on secret_santa.participants (event_id, lower(name));

alter table secret_santa.events enable row level security;
alter table secret_santa.participants enable row level security;
revoke all on all tables in schema secret_santa from public, anon, authenticated;

-- Create an event. Returns the public id and the organizer's private admin token.
create or replace function public.ss_create_event(p_name text, p_budget text)
returns json language plpgsql security definer set search_path = '' as $$
declare e secret_santa.events;
begin
  insert into secret_santa.events (name, budget)
  values (left(trim(coalesce(p_name, '')), 50), left(trim(coalesce(p_budget, '')), 20))
  returning * into e;
  return json_build_object('id', e.id, 'admin_token', e.admin_token);
end $$;

-- Public event info: names only, never tokens or pairings.
create or replace function public.ss_get_event(p_id uuid)
returns json language sql security definer set search_path = '' stable as $$
  select json_build_object(
    'name', e.name,
    'budget', e.budget,
    'drawn', e.drawn_at is not null,
    'participants', coalesce((
      select json_agg(p.name order by p.created_at)
      from secret_santa.participants p where p.event_id = e.id), '[]'::json))
  from secret_santa.events e where e.id = p_id;
$$;

-- Join an event. Returns the person's private token (their personal link).
create or replace function public.ss_join_event(p_id uuid, p_name text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  n text := left(trim(coalesce(p_name, '')), 40);
  ev secret_santa.events;
  tok uuid;
begin
  if n = '' then raise exception 'bad_name'; end if;
  select * into ev from secret_santa.events where id = p_id;
  if not found then raise exception 'not_found'; end if;
  if ev.drawn_at is not null then raise exception 'already_drawn'; end if;
  if (select count(*) from secret_santa.participants where event_id = p_id) >= 100 then
    raise exception 'full';
  end if;
  begin
    insert into secret_santa.participants (event_id, name) values (p_id, n) returning token into tok;
  exception when unique_violation then
    raise exception 'name_taken';
  end;
  return json_build_object('token', tok);
end $$;

-- Organizer removes a person (before the draw).
create or replace function public.ss_remove_participant(p_id uuid, p_admin uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from secret_santa.events
                 where id = p_id and admin_token = p_admin and drawn_at is null) then
    raise exception 'forbidden';
  end if;
  delete from secret_santa.participants where event_id = p_id and name = p_name;
end $$;

-- Organizer draws: one random loop, so nobody gets themselves.
create or replace function public.ss_draw(p_id uuid, p_admin uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ev secret_santa.events;
begin
  select * into ev from secret_santa.events where id = p_id and admin_token = p_admin for update;
  if not found then raise exception 'forbidden'; end if;
  if ev.drawn_at is not null then raise exception 'already_drawn'; end if;
  if (select count(*) from secret_santa.participants where event_id = p_id) < 3 then
    raise exception 'too_few';
  end if;
  with o as materialized (
    select id, row_number() over (order by random()) as rn, count(*) over () as c
    from secret_santa.participants where event_id = p_id
  )
  update secret_santa.participants p
     set receiver_id = nxt.id
    from o cur join o nxt on nxt.rn = (cur.rn % cur.c) + 1
   where p.id = cur.id;
  update secret_santa.events set drawn_at = now() where id = p_id;
end $$;

-- A participant looks up their own match using their private token.
create or replace function public.ss_reveal(p_token uuid)
returns json language sql security definer set search_path = '' stable as $$
  select json_build_object(
    'event', e.name, 'budget', e.budget, 'giver', p.name,
    'drawn', e.drawn_at is not null,
    'receiver', case when e.drawn_at is not null then r.name end)
  from secret_santa.participants p
  join secret_santa.events e on e.id = p.event_id
  left join secret_santa.participants r on r.id = p.receiver_id
  where p.token = p_token;
$$;

revoke all on function public.ss_create_event(text, text), public.ss_get_event(uuid),
  public.ss_join_event(uuid, text), public.ss_remove_participant(uuid, uuid, text),
  public.ss_draw(uuid, uuid), public.ss_reveal(uuid) from public;
grant execute on function public.ss_create_event(text, text), public.ss_get_event(uuid),
  public.ss_join_event(uuid, text), public.ss_remove_participant(uuid, uuid, text),
  public.ss_draw(uuid, uuid), public.ss_reveal(uuid) to anon, authenticated;
