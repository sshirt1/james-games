-- 🚗 Plate Spotter: 👥 trips shared with friends (plate-spotter/shared.js).
-- One copy of a shared trip and who is in it. Every device keeps its own copy too, merges the two (merge in engine.js) and
-- sends the result back with the version it started from; if someone else saved first, it gets theirs and merges again.
-- The one who has been in a trip the longest is its keeper: only they add friends or take people out.
-- Needs pinochle.sql, friends.sql (jg_is_friend) and hide_me.sql (jg_hidden_from_me). The page can only call these functions. Safe to run again.
create table if not exists public.plate_spotter_trips (
  id text primary key check (id ~ '^[a-z0-9]{4,16}$'),
  trip jsonb not null,
  v int not null default 1,
  updated_at timestamptz not null default now()
);
create table if not exists public.plate_spotter_trip_people (
  trip_id text not null references public.plate_spotter_trips (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  primary key (trip_id, player_id)
);
create index if not exists plate_spotter_trip_people_player on public.plate_spotter_trip_people (player_id);
alter table public.plate_spotter_trips enable row level security;
alter table public.plate_spotter_trip_people enable row level security;
revoke all on public.plate_spotter_trips, public.plate_spotter_trip_people from anon, authenticated;

create or replace function public.plate_trip_keeper(p_id text) returns uuid language sql stable security definer set search_path = '' as $$
  select player_id from public.plate_spotter_trip_people where trip_id = p_id order by joined_at, player_id limit 1
$$;
create or replace function public.plate_trip_ok(p_trip jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(p_trip) = 'object' and jsonb_typeof(p_trip -> 'f') = 'object' and jsonb_typeof(p_trip -> 'p') = 'array' and length(p_trip::text) < 8000, false)
$$;

-- Share a trip, or add more friends to one you keep. Up to 12 people in a trip, and 40 shared trips each. → the account ids that were added
create or replace function public.plate_trip_share(p_id text, p_trip jsonb, p_to uuid[]) returns uuid[] language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); who uuid; added uuid[] := '{}';
begin
  if me is null or not exists (select 1 from public.pinochle_players where id = me) then raise exception 'Sign in first.'; end if;
  if p_id is null or p_id !~ '^[a-z0-9]{4,16}$' or not public.plate_trip_ok(p_trip) then raise exception 'That trip can’t be shared.'; end if;
  if coalesce(array_length(p_to, 1), 0) not between 1 and 12 then raise exception 'Pick a friend first.'; end if;
  insert into public.plate_spotter_trips (id, trip) values (p_id, p_trip) on conflict (id) do nothing;
  if found then
    if (select count(*) from public.plate_spotter_trip_people where player_id = me) >= 40 then raise exception 'You’re sharing a lot of trips. Leave one first.'; end if;
    insert into public.plate_spotter_trip_people (trip_id, player_id) values (p_id, me);
  end if;
  perform 1 from public.plate_spotter_trips where id = p_id for update;
  if public.plate_trip_keeper(p_id) is distinct from me then raise exception 'Only the person who shared this trip can add friends.'; end if;
  foreach who in array p_to loop
    if who is null or who = me or not public.jg_is_friend(me, who) or exists (select 1 from public.plate_spotter_trip_people where trip_id = p_id and player_id = who)
      or (select count(*) from public.plate_spotter_trip_people where player_id = who) >= 40 then continue; end if;
    if (select count(*) from public.plate_spotter_trip_people where trip_id = p_id) >= 12 then raise exception 'A trip can have up to 12 people.'; end if;
    insert into public.plate_spotter_trip_people (trip_id, player_id) values (p_id, who); added := added || who;
  end loop;
  return added;
end $$;

-- My shared trips. p_known: { id: version } this page has already, so those come without the trip itself.
-- → [{ id, v, at: when I joined (seconds), keep: am I the keeper, who: [{ id, name }] the others, trip }]
create or replace function public.plate_trip_list(p_known jsonb default '{}'::jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'v', t.v, 'at', ceil(extract(epoch from m.joined_at))::bigint, 'keep', public.plate_trip_keeper(t.id) = auth.uid(),
    'who', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', case when public.jg_hidden_from_me(p.id) and not public.jg_is_friend(auth.uid(), p.id) then '🙈 Hidden' else p.name end) order by o.joined_at), '[]'::jsonb)
      from public.plate_spotter_trip_people o join public.pinochle_players p on p.id = o.player_id where o.trip_id = t.id and o.player_id <> auth.uid()),
    'trip', case when p_known ->> t.id = t.v::text then null else t.trip end) order by m.joined_at), '[]'::jsonb)
  from public.plate_spotter_trip_people m join public.plate_spotter_trips t on t.id = m.trip_id where m.player_id = auth.uid()
$$;

-- Save my merged copy. p_v: the version it was merged with. → { v } or, when someone else saved first, { v, trip }: merge again
create or replace function public.plate_trip_save(p_id text, p_v int, p_trip jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.plate_spotter_trips;
begin
  if not exists (select 1 from public.plate_spotter_trip_people where trip_id = p_id and player_id = auth.uid()) then raise exception 'You’re not in this trip.'; end if;
  if not public.plate_trip_ok(p_trip) then raise exception 'bad trip'; end if;
  select * into t from public.plate_spotter_trips where id = p_id for update;
  if t.v is distinct from p_v then return jsonb_build_object('v', t.v, 'trip', t.trip); end if;
  update public.plate_spotter_trips set trip = p_trip, v = v + 1, updated_at = now() where id = p_id;
  return jsonb_build_object('v', t.v + 1);
end $$;

-- Leave a trip, or (the keeper) take someone out. The last one out deletes it.
create or replace function public.plate_trip_leave(p_id text, p_who uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  perform 1 from public.plate_spotter_trips where id = p_id for update;
  if p_who is not null and p_who <> me and public.plate_trip_keeper(p_id) is distinct from me then raise exception 'Only the person who shared this trip can do that.'; end if;
  delete from public.plate_spotter_trip_people where trip_id = p_id and player_id = coalesce(p_who, me);
  delete from public.plate_spotter_trips t where t.id = p_id and not exists (select 1 from public.plate_spotter_trip_people where trip_id = p_id);
end $$;
revoke all on function public.plate_trip_keeper(text), public.plate_trip_ok(jsonb), public.plate_trip_share(text, jsonb, uuid[]), public.plate_trip_list(jsonb), public.plate_trip_save(text, int, jsonb), public.plate_trip_leave(text, uuid) from public, anon, authenticated;
grant execute on function public.plate_trip_share(text, jsonb, uuid[]), public.plate_trip_list(jsonb), public.plate_trip_save(text, int, jsonb), public.plate_trip_leave(text, uuid) to authenticated;
