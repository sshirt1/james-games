-- 🏡 My House: buying things with 🧱 Bricks, and friends visiting. Run after dream_house.sql, stats/supabase/bricks.sql,
-- friends.sql and my_house_prices.sql. The page can only call the functions at the end. Safe to run again.
-- The database keeps what each player owns, and only saves a house that's made of those things.
create table if not exists public.my_house_owned (
  owner uuid primary key references public.pinochle_players (id) on delete cascade,
  things jsonb not null default '{}'::jsonb,     -- { sofa: 2 }
  paints text[] not null default '{}',           -- 'color:31', 'wall:galaxy', 'floor:19'
  rooms int not null default 1,                  -- how many rooms they may have
  up boolean not null default false,             -- bought the second floor
  started boolean not null default false,        -- had the free first room (or brought an old house)
  visits boolean not null default true,          -- friends may visit
  last_buy text                                  -- so a purchase sent twice is only paid once
);
create table if not exists public.my_house_hearts (
  owner uuid not null references public.pinochle_players (id) on delete cascade,
  from_id uuid not null references public.pinochle_players (id) on delete cascade,
  primary key (owner, from_id)
);
alter table public.my_house_owned enable row level security; alter table public.my_house_hearts enable row level security;
revoke all on public.my_house_owned, public.my_house_hearts from anon, authenticated;

-- What's in a house: { things: { sofa: 2 }, paints: [every paint, wallpaper and floor that costs something], rooms: n }
create or replace function public.my_house_contents(h jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (select x from jsonb_array_elements(h -> 'rooms') x), t as (select y from r, jsonb_array_elements(r.x -> 'things') y),
  p as (select 'wall:' || (x -> 'wall' ->> 0) as i from r union select 'color:' || (x -> 'wall' ->> 1) from r union select 'floor:' || (x ->> 'floor') from r
    union select 'color:' || (y ->> 'c') from t left join public.my_house_prices d on d.item = y ->> 'k' where d.comes is distinct from (y ->> 'c')::int)
  select jsonb_build_object('rooms', (select count(*) from r), 'up', (select coalesce(bool_or((x ->> 'at')::int > 8), false) from r), 'things', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select y ->> 'k' k, count(*) n from t group by 1) q),
    'paints', (select coalesce(jsonb_agg(p.i), '[]'::jsonb) from p left join public.my_house_prices d on d.item = p.i where d.item is null or d.price > 0))
$$;
create or replace function public.my_house_ok(h jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(h) is distinct from 'object' or jsonb_typeof(h -> 'rooms') is distinct from 'array' or length(h::text) > 80000 or jsonb_array_length(h -> 'rooms') > 18 then return false; end if;
  return coalesce((select count(distinct x ->> 'at') = count(*) and bool_and((x ->> 'at') ~ '^(\d|1[0-7])$') from jsonb_array_elements(h -> 'rooms') x), true);   -- one room in a spot: 0 to 8 downstairs, 9 to 17 upstairs
exception when others then return false; end $$;
-- What a player owns. An account that had a house before Bricks owns everything that was in it.
create or replace function public.my_house_stuff(me uuid) returns public.my_house_owned language plpgsql security definer set search_path = '' as $$
declare o public.my_house_owned; c jsonb;
begin
  select * into o from public.my_house_owned where owner = me for update; if found then return o; end if;
  select public.my_house_contents(house) into c from public.dream_house_houses where owner = me and jsonb_array_length(house -> 'rooms') > 0;
  insert into public.my_house_owned (owner, things, paints, rooms, started) values (me, coalesce(c -> 'things', '{}'::jsonb), coalesce((select array_agg(x) from jsonb_array_elements_text(c -> 'paints') x), '{}'), greatest(1, coalesce((c ->> 'rooms')::int, 1)), c is not null) on conflict do nothing;
  select * into o from public.my_house_owned where owner = me for update; return o;
end $$;
create or replace function public.my_house_stuff_json(o public.my_house_owned) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('things', o.things, 'paints', to_jsonb(o.paints), 'rooms', o.rooms, 'up', o.up, 'started', o.started, 'visits', o.visits, 'hearts', (select count(*) from public.my_house_hearts where owner = o.owner))
$$;
create or replace function public.my_house_me() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin if auth.uid() is null or not exists (select 1 from public.pinochle_players where id = auth.uid()) then raise exception 'not signed in'; end if; return auth.uid(); end $$;

create or replace function public.my_house_load() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_house_me(); o public.my_house_owned; h public.dream_house_houses;
begin
  o := public.my_house_stuff(me); select * into h from public.dream_house_houses where owner = me;
  return jsonb_build_object('house', h.house, 'rev', coalesce(h.rev, 0), 'code', h.code, 'own', public.my_house_stuff_json(o), 'bricks', public.jg_bricks(true));
end $$;

-- Buy: { sofa: 2, "color:31": 1, room: 1, upstairs: 1 }. All of it or none of it. p_req: a made-up id for this purchase.
create or replace function public.my_house_buy(p_items jsonb, p_req text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_house_me(); o public.my_house_owned; w public.jg_bricks; r record; pr int; cost int := 0; kinds int := 0; rp int[] := array[0, 250, 400, 600, 850, 1150, 1500, 1900, 2400];   -- after the ninth, every room is 2400
begin
  if jsonb_typeof(p_items) is distinct from 'object' or length(p_items::text) > 4000 or coalesce(length(p_req), 0) not between 8 and 40 then raise exception 'bad order'; end if;
  o := public.my_house_stuff(me); w := public.jg_brick_wallet(me);
  if o.last_buy is distinct from p_req then
    for r in select key, value from jsonb_each_text(p_items) loop
      kinds := kinds + 1; if r.value !~ '^[1-9]\d?$' or r.value::int > 60 then raise exception 'bad order'; end if;
      if r.key = 'room' then
        if o.rooms + r.value::int > (case when o.up then 18 else 9 end) then raise exception 'no more rooms'; end if;
        for i in 1..r.value::int loop o.rooms := o.rooms + 1; cost := cost + rp[least(9, o.rooms - o.up::int)]; end loop; continue;
      end if;
      if r.key = 'upstairs' then   -- 🪜 the second floor comes with a room, which doesn't make the next one cost more
        if o.up or r.value::int > 1 then raise exception 'has upstairs'; end if; if o.rooms < 9 then raise exception 'fill downstairs first'; end if;
        o.up := true; o.rooms := o.rooms + 1; cost := cost + 5000; continue;
      end if;
      select price into pr from public.my_house_prices where item = r.key; if not found then raise exception 'not for sale'; end if;
      if r.key like '%:%' then if not (r.key = any (o.paints)) then o.paints := o.paints || r.key; cost := cost + pr; end if;
      else o.things := o.things || jsonb_build_object(r.key, coalesce((o.things ->> r.key)::int, 0) + r.value::int); cost := cost + pr * r.value::int; if (o.things ->> r.key)::int > 1080 then raise exception 'too many'; end if; end if;
    end loop;
    if kinds = 0 then raise exception 'bad order'; end if;
    if cost > w.balance then raise exception 'not enough bricks'; end if;
    update public.my_house_owned set things = o.things, paints = o.paints, rooms = o.rooms, up = o.up, last_buy = p_req where owner = me;
    if cost > 0 then
      update public.jg_bricks set balance = balance - cost where player_id = me;
      insert into public.jg_brick_log (player_id, day, kind, n, ref, items) values (me, public.jg_brick_today(), 'spend', -cost, 's:' || p_req, p_items);
    end if;
  end if;
  return jsonb_build_object('own', public.my_house_stuff_json(o), 'bricks', public.jg_bricks());
end $$;

-- 🎁 The first room's things, once
create or replace function public.my_house_start(p_type text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_house_me(); o public.my_house_owned; s text[];
begin
  s := case p_type when 'bedroom' then array['roundrug', 'bed', 'nightstand', 'lamp', 'window'] when 'living' then array['rug', 'loveseat', 'coffee', 'plant', 'window']
    when 'kids' then array['rug', 'bed', 'lowshelf', 'teddy', 'window'] when 'kitchen' then array['round', 'chair', 'stove', 'sinkc', 'window'] end;
  if s is null then raise exception 'bad room'; end if;
  o := public.my_house_stuff(me);
  if not o.started then
    select o.things || jsonb_object_agg(x, coalesce((o.things ->> x)::int, 0) + 1) into o.things from unnest(s) x; o.started := true;
    update public.my_house_owned set things = o.things, started = true where owner = me;
  end if;
  return jsonb_build_object('own', public.my_house_stuff_json(o));
end $$;
-- A house that was built on a device without an account, before Bricks: it can come along once, until Feb 15, 2027.
create or replace function public.my_house_bring(p_house jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_house_me(); o public.my_house_owned; c jsonb;
begin
  o := public.my_house_stuff(me);
  if o.started or now() > timestamptz '2027-02-15' or not public.my_house_ok(p_house) or jsonb_array_length(p_house -> 'rooms') > 9 or (public.my_house_contents(p_house) ->> 'up')::boolean then return jsonb_build_object('own', public.my_house_stuff_json(o), 'no', true); end if;
  c := public.my_house_contents(p_house);
  if exists (select 1 from jsonb_object_keys(c -> 'things') k where not exists (select 1 from public.my_house_prices where item = k)) then raise exception 'bad house'; end if;
  update public.my_house_owned set things = c -> 'things', paints = coalesce((select array_agg(x) from jsonb_array_elements_text(c -> 'paints') x), '{}'), rooms = greatest(1, (c ->> 'rooms')::int), started = true where owner = me returning * into o;
  return jsonb_build_object('own', public.my_house_stuff_json(o));
end $$;

-- Save. Like dream_house_save(), and everything in the house has to be owned.
create or replace function public.my_house_save(p_house jsonb, p_rev int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_house_me(); o public.my_house_owned; c jsonb; h public.dream_house_houses;
begin
  if not public.my_house_ok(p_house) then raise exception 'bad house'; end if;
  o := public.my_house_stuff(me); c := public.my_house_contents(p_house);
  if (c ->> 'rooms')::int > o.rooms or ((c ->> 'up')::boolean and not o.up) or exists (select 1 from jsonb_each_text(c -> 'things') t where t.value::int > coalesce((o.things ->> t.key)::int, 0))
    or exists (select 1 from jsonb_array_elements_text(c -> 'paints') x where not (x = any (o.paints))) then return jsonb_build_object('short', true, 'own', public.my_house_stuff_json(o)); end if;
  insert into public.dream_house_houses (owner, house) values (me, p_house) on conflict (owner) do nothing returning * into h;
  if h.owner is null then
    select * into h from public.dream_house_houses where owner = me for update;
    if h.rev <> coalesce(p_rev, 0) then return jsonb_build_object('stale', true, 'house', h.house, 'rev', h.rev, 'code', h.code, 'own', public.my_house_stuff_json(o)); end if;
    update public.dream_house_houses set house = p_house, rev = rev + 1, updated_at = now() where owner = me returning * into h;
  end if;
  return jsonb_build_object('rev', h.rev, 'code', h.code);
end $$;

-- ---------------------------------------------------------------- 👀 friends
create or replace function public.my_house_open(p boolean) returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_house_me(); begin perform public.my_house_stuff(me); update public.my_house_owned set visits = coalesce(p, true) where owner = me; return coalesce(p, true); end $$;
create or replace function public.my_house_can_visit(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.jg_friends f where f.status = 'friends' and ((f.a = auth.uid() and f.b = p) or (f.b = auth.uid() and f.a = p)))
    and coalesce((select visits from public.my_house_owned where owner = p), true)
$$;
-- My friends' houses: [{ id, name, house: [name words], out, rooms, hearts, mine: I gave a ❤️ }]
create or replace function public.my_house_friends() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x ->> 'at' desc), '[]'::jsonb) from (
    select jsonb_build_object('id', p.id, 'name', p.name, 'house', h.house -> 'name', 'out', h.house -> 'out', 'rooms', jsonb_array_length(h.house -> 'rooms'), 'up', (public.my_house_contents(h.house) ->> 'up')::boolean, 'at', h.updated_at,
      'hearts', (select count(*) from public.my_house_hearts where owner = p.id), 'mine', exists (select 1 from public.my_house_hearts where owner = p.id and from_id = auth.uid())) x
    from public.dream_house_houses h join public.pinochle_players p on p.id = h.owner where jsonb_array_length(h.house -> 'rooms') > 0 and public.my_house_can_visit(p.id)) q
$$;
create or replace function public.my_house_visit(p uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('house', h.house, 'name', n.name, 'hearts', (select count(*) from public.my_house_hearts where owner = p), 'mine', exists (select 1 from public.my_house_hearts where owner = p and from_id = auth.uid()))
  from public.dream_house_houses h join public.pinochle_players n on n.id = h.owner where h.owner = p and public.my_house_can_visit(p)
$$;
create or replace function public.my_house_heart(p uuid, p_on boolean) returns int language plpgsql security definer set search_path = '' as $$
begin
  if not public.my_house_can_visit(p) then raise exception 'not friends'; end if;
  if p_on then insert into public.my_house_hearts (owner, from_id) values (p, auth.uid()) on conflict do nothing; else delete from public.my_house_hearts where owner = p and from_id = auth.uid(); end if;
  return (select count(*) from public.my_house_hearts where owner = p);
end $$;
revoke all on function public.my_house_contents(jsonb), public.my_house_ok(jsonb), public.my_house_stuff(uuid), public.my_house_stuff_json(public.my_house_owned), public.my_house_me(), public.my_house_load(), public.my_house_buy(jsonb, text), public.my_house_start(text), public.my_house_bring(jsonb), public.my_house_save(jsonb, int), public.my_house_open(boolean), public.my_house_can_visit(uuid), public.my_house_friends(), public.my_house_visit(uuid), public.my_house_heart(uuid, boolean) from public, anon, authenticated;
grant execute on function public.my_house_load(), public.my_house_buy(jsonb, text), public.my_house_start(text), public.my_house_bring(jsonb), public.my_house_save(jsonb, int), public.my_house_open(boolean), public.my_house_friends(), public.my_house_visit(uuid), public.my_house_heart(uuid, boolean) to authenticated;
