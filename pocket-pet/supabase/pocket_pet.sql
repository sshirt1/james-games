-- Pocket Pet: each family account's pet, kept on the server so it lives on between visits and on any device.
-- It uses the family accounts from Pinochle (the pinochle_players table), so pinochle/supabase/pinochle.sql
-- must already be set up in the same Supabase project (it is, in the family project).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run.
-- Safe to run again (it only creates what's missing and replaces the functions).
--
-- The rules here match pocket-pet/pet.js (test/pet.test.js checks they agree). The server works out the time,
-- so changing the clock on the iPad can't hurry or cheat the pet. Every need lasts 30 hours from full; nothing
-- bad happens before then, and the worst thing after that is a tummy ache that 💊 medicine fixes.
-- ⏸️ Pause freezes the pet (for trips away) until it's unpaused.

-- ---------------------------------------------------------------- tables
create table if not exists public.pocket_pet_pets (
  owner uuid primary key references public.pinochle_players (id) on delete cascade,
  name text not null,
  look jsonb not null default '{}',
  hat text not null default '',
  room text not null default 'home',
  items text[] not null default '{}',
  coins int not null default 20,
  food double precision not null default 100,
  fun double precision not null default 100,
  clean double precision not null default 100,
  energy double precision not null default 100,
  sleeping boolean not null default false,
  sick boolean not null default false,
  sick_count int not null default 0,
  hatched_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  tz text not null default 'UTC',
  care_days int not null default 0,
  streak int not null default 0,
  best_streak int not null default 0,
  last_care_day date,
  gift_day date,
  play_day date,
  play_coins int not null default 0,
  hearts_got int not null default 0
);

-- Family members can send a pet ❤️ once a day.
create table if not exists public.pocket_pet_hearts (
  from_id uuid not null references public.pinochle_players (id) on delete cascade,
  to_id uuid not null references public.pocket_pet_pets (owner) on delete cascade,
  day date not null,
  at timestamptz not null default now(),
  primary key (from_id, to_id, day)
);
-- added after the first version (safe if they're already there)
alter table public.pocket_pet_pets add column if not exists extra text not null default '';
alter table public.pocket_pet_pets add column if not exists paused_at timestamptz;

create index if not exists pocket_pet_hearts_to on public.pocket_pet_hearts (to_id, at desc);

-- Nobody reads or writes these tables directly: only through the functions below.
alter table public.pocket_pet_pets enable row level security;
alter table public.pocket_pet_hearts enable row level security;

-- ---------------------------------------------------------------- rules
-- The shop (same ids, kinds and prices as CATALOG in pet.js).
create or replace function public.pocket_pet_catalog()
returns table (id text, kind text, price int)
language sql immutable as $$
  values
    ('bow', 'hat', 15), ('flower', 'hat', 15), ('daisy', 'hat', 10), ('hibiscus', 'hat', 12),
    ('sunflower', 'hat', 14), ('clover', 'hat', 10), ('leaf', 'hat', 10), ('feather', 'hat', 12),
    ('starclip', 'hat', 15), ('moon', 'hat', 15), ('snowflake', 'hat', 12), ('butterfly', 'hat', 18),
    ('ladybug', 'hat', 14), ('bee', 'hat', 14), ('cherries', 'hat', 12), ('lollipop', 'hat', 14),
    ('balloon', 'hat', 16), ('cap', 'hat', 20), ('sunhat', 'hat', 25), ('helmet', 'hat', 25),
    ('beanie', 'hat', 22), ('party', 'hat', 25), ('strawberry', 'hat', 18), ('mushroom', 'hat', 22),
    ('pumpkin', 'hat', 24), ('cactus', 'hat', 20), ('rainbow', 'hat', 30), ('cloud', 'hat', 18),
    ('chick', 'hat', 28), ('frog', 'hat', 28), ('bird', 'hat', 28), ('snail', 'hat', 24),
    ('turtle', 'hat', 30), ('crab', 'hat', 30), ('octopus', 'hat', 32), ('cupcakehat', 'hat', 20),
    ('cakehat', 'hat', 30), ('donuthat', 'hat', 20), ('catears', 'hat', 30), ('antenna', 'hat', 30),
    ('devil', 'hat', 32), ('headphones', 'hat', 35), ('propeller', 'hat', 38), ('tophat', 'hat', 40),
    ('chef', 'hat', 40), ('santa', 'hat', 40), ('flowercrown', 'hat', 42), ('halo', 'hat', 45),
    ('cowboy', 'hat', 45), ('gradcap', 'hat', 50), ('pirate', 'hat', 55), ('viking', 'hat', 60),
    ('crown', 'hat', 60), ('wizard', 'hat', 70), ('horn', 'hat', 80),
    ('glasses', 'extra', 30), ('nerdglasses', 'extra', 25), ('heartglasses', 'extra', 35), ('starglasses', 'extra', 35),
    ('monocle', 'extra', 40), ('goggles', 'extra', 30), ('mustache', 'extra', 25), ('clownnose', 'extra', 15),
    ('bowtie', 'extra', 20), ('necktie', 'extra', 22), ('scarf', 'extra', 25), ('bandana', 'extra', 20),
    ('medal', 'extra', 35), ('bell', 'extra', 18), ('lei', 'extra', 30), ('necklace', 'extra', 22),
    ('pearls', 'extra', 40), ('gem', 'extra', 60), ('heartpendant', 'extra', 30), ('ribbon', 'extra', 15),
    ('garden', 'room', 50), ('flowers', 'room', 50), ('forest', 'room', 60), ('farm', 'room', 60),
    ('playground', 'room', 60), ('beach', 'room', 80), ('snow', 'room', 80), ('autumn', 'room', 70),
    ('camping', 'room', 70), ('kitchen', 'room', 70), ('library', 'room', 75), ('bakery', 'room', 80),
    ('desert', 'room', 80), ('arctic', 'room', 90), ('jungle', 'room', 90), ('candy', 'room', 100),
    ('rainbow-land', 'room', 100), ('city', 'room', 100), ('underwater', 'room', 110), ('clouds', 'room', 110),
    ('disco', 'room', 110), ('pirate-ship', 'room', 120), ('dinoland', 'room', 120), ('space', 'room', 120),
    ('castle', 'room', 150),
    ('cookie', 'treat', 3), ('melon', 'treat', 3), ('icecream', 'treat', 4), ('donut', 'treat', 4),
    ('cupcake', 'treat', 5), ('pizza', 'treat', 5), ('strawberry-treat', 'treat', 2), ('banana', 'treat', 2),
    ('grapes', 'treat', 2), ('cherry', 'treat', 3), ('peach', 'treat', 3), ('pineapple', 'treat', 3),
    ('mango', 'treat', 3), ('cake', 'treat', 5), ('birthday', 'treat', 8), ('chocolate', 'treat', 4),
    ('candy-treat', 'treat', 2), ('lolly', 'treat', 3), ('pudding', 'treat', 4), ('pie', 'treat', 5),
    ('popcorn', 'treat', 3), ('pretzel', 'treat', 3), ('waffle', 'treat', 4), ('pancakes', 'treat', 5),
    ('honey', 'treat', 4), ('juice', 'treat', 2), ('milk', 'treat', 2), ('burger', 'treat', 6),
    ('taco', 'treat', 5), ('sushi', 'treat', 6)
$$;

-- A time zone name the server knows, or UTC.
create or replace function public.pocket_pet_tz(tz text)
returns text language plpgsql stable as $$
begin
  if tz is null or length(tz) > 64 then return 'UTC'; end if;
  perform now() at time zone tz;
  return tz;
exception when others then return 'UTC';
end $$;

-- Where the needs are at time t (doesn't save). Same sums as settle() in pet.js.
create or replace function public.pocket_pet_settle(p public.pocket_pet_pets, t timestamptz)
returns public.pocket_pet_pets
language plpgsql stable as $$
declare
  h double precision;
  r double precision := 100.0 / 30;   -- HOURS_TO_EMPTY
  awake_h double precision;
  asleep_h double precision;
  down double precision;
begin
  if p.hatched_at is null or p.paused_at is not null then  -- an egg or a paused pet doesn't change
    if t > p.updated_at then p.updated_at := t; end if;
    return p;
  end if;
  if t <= p.updated_at then return p; end if;
  h := extract(epoch from (t - p.updated_at)) / 3600.0;
  -- awake, energy runs down; when it reaches 0 the pet falls asleep by itself (being tired never makes it sick)
  awake_h := case when p.sleeping then 0 else least(h, p.energy / r) end;
  asleep_h := h - awake_h;
  down := awake_h * r + asleep_h * r * 0.5;  -- SLEEP_SLOW
  p.food := greatest(0, least(100, p.food - down));
  p.fun := greatest(0, least(100, p.fun - down));
  p.clean := greatest(0, least(100, p.clean - down));
  if asleep_h > 0 then
    p.energy := greatest(0, least(100, (case when p.sleeping then p.energy else 0 end) + asleep_h * 100 / 1));  -- SLEEP_FILL_HOURS
    p.sleeping := true;
  else p.energy := greatest(0, least(100, p.energy - awake_h * r)); end if;
  if not p.sick and least(p.food, p.fun, p.clean) <= 0 then
    p.sick := true; p.streak := 0;
  end if;
  p.updated_at := t;
  return p;
end $$;

-- A visit that looks after the pet: counts the day for growing up and for the streak (same as care() in pet.js).
create or replace function public.pocket_pet_care(p public.pocket_pet_pets, d date)
returns public.pocket_pet_pets
language plpgsql immutable as $$
begin
  if p.sick or p.hatched_at is null then return p; end if;
  if p.last_care_day is null then p.care_days := 1; p.streak := 1;
  elsif d > p.last_care_day then
    p.care_days := p.care_days + 1;
    p.streak := case when d - p.last_care_day <= 2 and p.streak > 0 then p.streak + 1 else 1 end;
  elsif p.streak = 0 then p.streak := 1;
  end if;
  if not (d < p.last_care_day) or p.last_care_day is null then p.last_care_day := d; end if;
  p.best_streak := greatest(p.best_streak, p.streak);
  return p;
end $$;

-- What the page gets back: the pet plus the server time (the page uses it to keep its own clock in step).
create or replace function public.pocket_pet_reply(p public.pocket_pet_pets, result jsonb)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pet', case when p.owner is null then null else to_jsonb(p) end,
    'now', now(),
    'result', coalesce(result, '{}'::jsonb),
    'hearts', coalesce((
      select jsonb_agg(jsonb_build_object('from', h.from_id, 'name', pl.name, 'at', h.at) order by h.at desc)
      from (select * from pocket_pet_hearts where to_id = p.owner and at > now() - interval '7 days' order by at desc limit 20) h
      join pinochle_players pl on pl.id = h.from_id), '[]'::jsonb));
$$;

create or replace function public.pocket_pet_clean_look(l jsonb)
returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'shape', case when l ->> 'shape' in ('blob', 'kitty', 'bunny', 'bear', 'dino', 'octo') then l ->> 'shape' else 'blob' end,
    'color', case when jsonb_typeof(l -> 'color') = 'number' and (l ->> 'color') ~ '^(1?[0-9])$' then (l ->> 'color')::int else 0 end,
    'pattern', case when l ->> 'pattern' in ('plain', 'spots', 'stripes', 'belly', 'hearts', 'stars', 'patch', 'socks') then l ->> 'pattern' else 'plain' end,
    'eyes', case when l ->> 'eyes' in ('round', 'sparkle', 'big', 'lashes') then l ->> 'eyes' else 'round' end);
$$;

create or replace function public.pocket_pet_clean_name(n text)
returns text
language plpgsql immutable as $$
declare s text := left(btrim(regexp_replace(coalesce(n, ''), '\s+', ' ', 'g')), 16);
begin
  if s = '' then raise exception 'Give your pet a name!'; end if;
  return s;
end $$;

-- ---------------------------------------------------------------- my pet
create or replace function public.pocket_pet_get(p_tz text default 'UTC')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p pocket_pet_pets;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into p from pocket_pet_pets where owner = me for update;
  if not found then return pocket_pet_reply(null, null); end if;
  p := pocket_pet_settle(p, now());
  p.tz := pocket_pet_tz(p_tz);
  update pocket_pet_pets set food = p.food, fun = p.fun, clean = p.clean, energy = p.energy, sick = p.sick, sleeping = p.sleeping,
    streak = p.streak, updated_at = p.updated_at, tz = p.tz where owner = me;
  return pocket_pet_reply(p, null);
end $$;

create or replace function public.pocket_pet_create(p_name text, p_look jsonb, p_tz text default 'UTC')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p pocket_pet_pets;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if not exists (select 1 from pinochle_players where id = me) then raise exception 'Unknown player account.'; end if;
  if exists (select 1 from pocket_pet_pets where owner = me) then raise exception 'You already have a pet!'; end if;
  insert into pocket_pet_pets (owner, name, look, tz)
  values (me, pocket_pet_clean_name(p_name), pocket_pet_clean_look(coalesce(p_look, '{}')), pocket_pet_tz(p_tz))
  returning * into p;
  return pocket_pet_reply(p, null);
end $$;

-- Do one thing to my pet (same as act() in pet.js). Errors are kid-friendly messages.
create or replace function public.pocket_pet_act(p_action text, p_arg text default '', p_tz text default 'UTC')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p pocket_pet_pets;
  t timestamptz := now();
  tz text := pocket_pet_tz(p_tz);
  d date;
  res jsonb := '{}';
  it record;
  n int;
  got int;
  l jsonb;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select * into p from pocket_pet_pets where owner = me for update;
  if not found then raise exception 'You don’t have a pet yet.'; end if;
  p := pocket_pet_settle(p, t);
  p.tz := tz;
  d := (t at time zone tz)::date;
  p_arg := coalesce(p_arg, '');

  if p.paused_at is not null and p_action not in ('unpause', 'buy', 'wear', 'unwear', 'room', 'style', 'rename') then
    raise exception 'Your pet is paused. ⏸️ Tap ▶️ to come back first!';
  end if;
  if p_action in ('feed', 'play', 'pet', 'clean', 'sleep', 'wake', 'medicine', 'gift', 'pause') and p.hatched_at is null then
    raise exception 'Hatch the egg first! 🥚';
  end if;
  if p_action in ('feed', 'play', 'clean', 'sleep', 'pause') and p.sick then
    raise exception 'I have a tummy ache… 🤒 I need medicine first! 💊';
  end if;
  if p_action in ('feed', 'play') and p.sleeping then
    raise exception 'Shh! I’m sleeping. Wake me up first. 😴';
  end if;

  case p_action
  when 'hatch' then
    if p.hatched_at is not null then raise exception 'Already hatched!'; end if;
    p.hatched_at := t; p.updated_at := t;
    p := pocket_pet_care(p, d);
  when 'feed' then
    if p_arg in ('', 'meal') then
      if p.food >= 98 then raise exception 'I’m full! 😋'; end if;
      p.food := 100;
    else
      select * into it from pocket_pet_catalog() c where c.id = p_arg;
      if not found or it.kind <> 'treat' then raise exception 'That isn’t a treat.'; end if;
      if p.coins < it.price then raise exception 'You need % 🪙 for that.', it.price; end if;
      p.coins := p.coins - it.price;
      p.food := least(100, p.food + 15);  -- TREAT_FOOD
      p.fun := least(100, p.fun + 20);    -- TREAT_FUN
    end if;
    p := pocket_pet_care(p, d);
  when 'play' then
    if p.play_day is distinct from d then p.play_day := d; p.play_coins := 0; end if;
    n := case when p_arg ~ '^[0-9]{1,4}$' then p_arg::int else 0 end;
    got := greatest(0, least(n, 25, 60 - p.play_coins));  -- PLAY_COINS_PER_GAME, PLAY_COINS_PER_DAY
    p.coins := p.coins + got; p.play_coins := p.play_coins + got;
    res := jsonb_build_object('coins', got);
    p.fun := 100;  -- one game fills fun all the way
    p := pocket_pet_care(p, d);
  when 'pet' then
    if not p.sick then p.fun := least(100, p.fun + 5); end if;  -- PET_FUN
    p := pocket_pet_care(p, d);
  when 'clean' then
    p.clean := 100;
    p := pocket_pet_care(p, d);
  when 'sleep' then
    if p.sleeping then raise exception 'Already asleep. 💤'; end if;
    p.sleeping := true;
    p := pocket_pet_care(p, d);
  when 'wake' then
    if not p.sleeping then raise exception 'I’m already awake!'; end if;
    p.sleeping := false;
    p := pocket_pet_care(p, d);
  when 'medicine' then
    if not p.sick then raise exception 'I feel great! No medicine needed. 😊'; end if;
    p.sick := false; p.sick_count := p.sick_count + 1;
    p.food := 100; p.fun := 100; p.clean := 100; p.energy := 100;
    p := pocket_pet_care(p, d);
  when 'gift' then
    if p.gift_day = d then raise exception 'You already opened today’s present. Come back tomorrow! 🎁'; end if;
    p.gift_day := d;
    n := 10 + floor(random() * 16)::int;  -- GIFT_MIN..GIFT_MAX
    p.coins := p.coins + n;
    res := jsonb_build_object('coins', n);
    if random() < 0.25 then  -- GIFT_ITEM_CHANCE
      select c.id into it from pocket_pet_catalog() c
      where c.kind in ('hat', 'extra') and c.price <= 40 and not (c.id = any (p.items)) order by random() limit 1;
      if found then p.items := p.items || it.id; res := res || jsonb_build_object('item', it.id); end if;
    end if;
    p := pocket_pet_care(p, d);
  when 'buy' then
    select * into it from pocket_pet_catalog() c where c.id = p_arg;
    if not found or it.kind = 'treat' then raise exception 'That isn’t in the shop.'; end if;
    if it.id = any (p.items) then raise exception 'You already have that!'; end if;
    if p.coins < it.price then raise exception 'You need % 🪙 for that.', it.price; end if;
    p.coins := p.coins - it.price; p.items := p.items || it.id;
  when 'wear' then  -- a hat goes on the head, an extra on the face or neck; '' takes the hat off
    if p_arg = '' then p.hat := '';
    else
      if not (p_arg = any (p.items)) then raise exception 'Buy it in the shop first.'; end if;
      select * into it from pocket_pet_catalog() c where c.id = p_arg;
      if not found or it.kind not in ('hat', 'extra') then raise exception 'You can’t wear that.'; end if;
      if it.kind = 'hat' then p.hat := p_arg; else p.extra := p_arg; end if;
    end if;
  when 'unwear' then
    if p_arg = 'extra' then p.extra := ''; else p.hat := ''; end if;
  when 'pause' then
    if p.paused_at is not null then raise exception 'Already paused. ⏸️'; end if;
    p.paused_at := t;
    p := pocket_pet_care(p, d);
  when 'unpause' then
    if p.paused_at is null then raise exception 'Not paused! ▶️'; end if;
    -- the days away don't count against the streak
    n := d - (p.paused_at at time zone tz)::date - 1;
    if n > 0 and p.last_care_day is not null then p.last_care_day := p.last_care_day + n; end if;
    p.paused_at := null; p.updated_at := t;
    p := pocket_pet_care(p, d);
  when 'room' then
    if p_arg not in ('', 'home') and not (p_arg = any (p.items)) then raise exception 'Buy it in the shop first.'; end if;
    if p_arg not in ('', 'home') and not exists (select 1 from pocket_pet_catalog() c where c.id = p_arg and c.kind = 'room') then
      raise exception 'That isn’t a room.';
    end if;
    p.room := coalesce(nullif(p_arg, ''), 'home');
  when 'style' then
    begin l := p_arg::jsonb; exception when others then l := '{}'; end;
    if jsonb_typeof(l) <> 'object' then l := '{}'; end if;
    p.look := pocket_pet_clean_look(l);
  when 'rename' then
    p.name := pocket_pet_clean_name(p_arg);
  else
    raise exception 'Unknown action.';
  end case;

  update pocket_pet_pets set
    name = p.name, look = p.look, hat = p.hat, extra = p.extra, paused_at = p.paused_at, room = p.room, items = p.items, coins = p.coins,
    food = p.food, fun = p.fun, clean = p.clean, energy = p.energy, sleeping = p.sleeping, sick = p.sick,
    sick_count = p.sick_count, hatched_at = p.hatched_at, updated_at = p.updated_at, tz = p.tz,
    care_days = p.care_days, streak = p.streak, best_streak = p.best_streak, last_care_day = p.last_care_day,
    gift_day = p.gift_day, play_day = p.play_day, play_coins = p.play_coins
  where owner = me;
  return pocket_pet_reply(p, res);
end $$;

-- ---------------------------------------------------------------- friends' pets
-- My pet and my friends' pets as they are right now, for the 👥 Friends' pets page (and whether I already sent each one ❤️ today).
create or replace function public.pocket_pet_family(p_tz text default 'UTC')
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  res jsonb;
begin
  -- Only your own pet and your 👥 friends' pets (jg_friends, stats/supabase/friends.sql): accounts aren't listed to everyone.
  execute format($q$
    select coalesce(jsonb_agg(x order by (x ->> 'care_days')::int desc, x ->> 'name'), '[]'::jsonb)
    from (
      select jsonb_build_object(
        'owner', s.owner, 'owner_name', pl.name, 'name', s.name, 'look', s.look, 'hat', s.hat, 'extra', s.extra, 'room', s.room,
        'paused_at', s.paused_at,
        'food', s.food, 'fun', s.fun, 'clean', s.clean, 'energy', s.energy, 'sleeping', s.sleeping, 'sick', s.sick,
        'hatched_at', s.hatched_at, 'updated_at', s.updated_at, 'care_days', s.care_days, 'streak', s.streak,
        'best_streak', s.best_streak, 'hearts_got', s.hearts_got, 'created_at', s.created_at,
        'sent_today', exists (select 1 from pocket_pet_hearts h where h.from_id = $1 and h.to_id = s.owner
                               and h.day = (now() at time zone pocket_pet_tz($2))::date)) as x
      from pocket_pet_pets p
      cross join lateral pocket_pet_settle(p, now()) s
      join pinochle_players pl on pl.id = p.owner
      where p.owner = $1 %s
    ) q$q$,
    case when to_regclass('public.jg_friends') is null then ''
      else 'or exists (select 1 from jg_friends f where f.status = ''friends'' and ((f.a = $1 and f.b = p.owner) or (f.a = p.owner and f.b = $1)))' end)
  into res using auth.uid(), p_tz;
  return res;
end;
$$;

-- Send someone's pet ❤️ (once a day each). It cheers the pet up a little.
create or replace function public.pocket_pet_send_heart(p_to uuid, p_tz text default 'UTC')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  p pocket_pet_pets;
  d date := (now() at time zone pocket_pet_tz(p_tz))::date;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if p_to = me then raise exception 'That’s your own pet! 😄'; end if;
  select * into p from pocket_pet_pets where owner = p_to for update;
  if not found or p.hatched_at is null then raise exception 'That pet hasn’t hatched yet.'; end if;
  insert into pocket_pet_hearts (from_id, to_id, day) values (me, p_to, d) on conflict do nothing;
  if not found then return jsonb_build_object('ok', true, 'already', true); end if;
  p := pocket_pet_settle(p, now());
  if not p.sick then p.fun := least(100, p.fun + 10); end if;  -- HEART_FUN
  update pocket_pet_pets set food = p.food, fun = p.fun, clean = p.clean, energy = p.energy, sick = p.sick, sleeping = p.sleeping,
    streak = p.streak, updated_at = p.updated_at, hearts_got = hearts_got + 1 where owner = p_to;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.pocket_pet_get(text) from public, anon;
revoke all on function public.pocket_pet_create(text, jsonb, text) from public, anon;
revoke all on function public.pocket_pet_act(text, text, text) from public, anon;
revoke all on function public.pocket_pet_send_heart(uuid, text) from public, anon;
revoke all on function public.pocket_pet_reply(public.pocket_pet_pets, jsonb) from public, anon, authenticated;
grant execute on function public.pocket_pet_get(text) to authenticated;
grant execute on function public.pocket_pet_create(text, jsonb, text) to authenticated;
grant execute on function public.pocket_pet_act(text, text, text) to authenticated;
grant execute on function public.pocket_pet_send_heart(uuid, text) to authenticated;
grant execute on function public.pocket_pet_family(text) to anon, authenticated;
