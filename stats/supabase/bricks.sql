-- 🧱 Bricks: what players earn all over James Games and spend on My House (dream-house/).
-- The database works out every Brick by itself, when a game's result, a medal or the daily puzzle is saved. The page can
-- only ask how many there are (jg_bricks) and spend them (dream-house/supabase/my_house.sql).
-- How much things pay is in jg_brick_rules: change a number there and it counts from then on (raise, don't cut).
-- Bricks can't be bought or sold, and nobody can give away their own: a 🎁 gift to a friend is new Bricks, with its own limits
-- (the end of this file). Players' own devices report game results, so the daily limit is also what
-- keeps made-up results from being worth much.
-- Needs pinochle.sql, usage.sql (jg_am_owner), friends.sql (jg_is_friend) and medals.sql, and every game's tables. Safe to run again: run it again
-- after adding a game with a results table, so the new game pays Bricks too.
create table if not exists public.jg_brick_rules (key text primary key, n int not null check (n >= 0), note text not null);
insert into public.jg_brick_rules (key, n, note) values
  ('gift', 300, 'a new account''s first Bricks'), ('cap', 100, 'the most in a day, not counting medals'),
  ('visit', 5, 'first visit of the day'), ('daily', 15, 'solving the daily puzzle'), ('daily_try', 5, 'finishing it without solving it'),
  ('game', 5, 'finishing a game'), ('win', 5, 'more for winning it'), ('round', 2, 'a round of a challenge match'), ('round_win', 2, 'more for winning the round'), ('min_seconds', 45, 'a shorter game doesn''t count'),
  ('medal1', 5, 'bronze medal'), ('medal2', 10, 'silver medal'), ('medal3', 20, 'gold medal'), ('medal4', 40, 'diamond medal'),
  ('friend', 5, 'a friend''s gift'), ('friend_cap', 50, 'the most gift Bricks collected in a day, on top of the rest'), ('friend_hours', 24, 'how long a gift waits')
on conflict (key) do nothing;

create table if not exists public.jg_bricks (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  balance int not null default 0 check (balance >= 0),
  earned int not null default 0,      -- everything ever earned (the gift too), so a page can tell what's new
  day date,                           -- the last day something counted toward the daily limit, and how much
  day_n int not null default 0,
  created_at timestamptz not null default now()
);
-- What happened, newest 60 days (older ones become one line a day in jg_brick_days). ref keeps anything from paying twice.
create table if not exists public.jg_brick_log (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  day date not null,
  kind text not null,                 -- gift (the welcome one), visit, daily, game, win, medal, friend (a friend's gift), spend
  n int not null,
  ref text not null,
  items jsonb,                        -- what was bought
  at timestamptz not null default now(),
  unique (player_id, ref)
);
create index if not exists jg_brick_log_day on public.jg_brick_log (day);
create table if not exists public.jg_brick_days (day date not null, kind text not null, n int not null, times int not null, primary key (day, kind));
alter table public.jg_brick_rules enable row level security; alter table public.jg_bricks enable row level security;
alter table public.jg_brick_log enable row level security; alter table public.jg_brick_days enable row level security;
-- 🎁 Gifts from friends, kept 60 days, and the last day each player finished a game (only then can they send one)
create table if not exists public.jg_brick_gifts (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.pinochle_players (id) on delete cascade,
  to_id uuid not null references public.pinochle_players (id) on delete cascade,
  day date not null, n int not null,
  created_at timestamptz not null default now(),
  collected_at timestamptz,
  pushed_at timestamptz,              -- when jg-push sent a notification for it
  unique (from_id, to_id, day)
);
create index if not exists jg_brick_gifts_to on public.jg_brick_gifts (to_id, created_at desc);
create table if not exists public.jg_brick_played (player_id uuid primary key references public.pinochle_players (id) on delete cascade, day date not null);
alter table public.jg_brick_gifts enable row level security; alter table public.jg_brick_played enable row level security;
revoke all on public.jg_brick_rules, public.jg_bricks, public.jg_brick_log, public.jg_brick_days, public.jg_brick_gifts, public.jg_brick_played from anon, authenticated;

create or replace function public.jg_brick_today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/Chicago')::date $$;
create or replace function public.jg_brick_rule(k text) returns int language sql stable security definer set search_path = '' as $$ select coalesce((select n from public.jg_brick_rules where key = k), 0) $$;

-- A player's wallet, made (with the gift in it) the first time it's needed
create or replace function public.jg_brick_wallet(p uuid) returns public.jg_bricks language plpgsql security definer set search_path = '' as $$
declare w public.jg_bricks; g int := public.jg_brick_rule('gift');
begin
  insert into public.jg_bricks (player_id, balance, earned) values (p, g, g) on conflict do nothing;
  if found then insert into public.jg_brick_log (player_id, day, kind, n, ref) values (p, public.jg_brick_today(), 'gift', g, 'gift') on conflict do nothing; end if;
  select * into w from public.jg_bricks where player_id = p for update; return w;
end $$;
-- Pay a player. Gives back how much they got: 0 if this was paid before, less if they're near the day's limit.
create or replace function public.jg_give_bricks(p uuid, p_kind text, p_n int, p_ref text, p_capped boolean default true) returns int language plpgsql security definer set search_path = '' as $$
declare w public.jg_bricks; t date := public.jg_brick_today(); a int := p_n; used int;
begin
  if p is null or p_n <= 0 then return 0; end if;
  w := public.jg_brick_wallet(p); used := case when w.day = t then w.day_n else 0 end;
  if p_capped then a := least(a, greatest(0, public.jg_brick_rule('cap') - used)); end if;
  if a <= 0 then return 0; end if;
  insert into public.jg_brick_log (player_id, day, kind, n, ref) values (p, t, p_kind, a, left(p_ref, 120)) on conflict do nothing;
  if not found then return 0; end if;
  update public.jg_bricks set balance = balance + a, earned = earned + a, day = case when p_capped then t else day end, day_n = case when p_capped then used + a else day_n end where player_id = p;
  return a;
end $$;

-- This player finished a game today
create or replace function public.jg_brick_play(p uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.jg_brick_played (player_id, day) values (p, public.jg_brick_today()) on conflict (player_id) do update set day = excluded.day where public.jg_brick_played.day <> excluded.day
$$;

-- ---------------------------------------------------------------- 🎮 games
-- Runs at the end of saving a game's result, once for each player. tg_argv: the game's key, and its table of games ('' when
-- each row stands alone). Winning pays more only when there was somebody to beat.
create or replace function public.jg_brick_game() returns trigger language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new); g jsonb := '{}'::jsonb; won boolean; secs numeric; r text;
begin
  if new.player_id is null then return null; end if;
  begin
    r := 'g:' || tg_argv[0] || ':';
    if tg_argv[1] <> '' then
      execute format('select to_jsonb(x) from public.%I x where x.id = $1', tg_argv[1]) into g using j ->> 'game_id'; r := r || (j ->> 'game_id');
      secs := extract(epoch from (g ->> 'ended_at')::timestamptz - (g ->> 'started_at')::timestamptz);
      if g is not null then perform public.jg_brick_play(new.player_id); end if;
      if g is null or secs < public.jg_brick_rule('min_seconds') then return null; end if;
      won := coalesce((j ->> 'won')::boolean, (j ->> 'place')::int = 1, (j ->> 'team')::int = (g ->> 'winner_team')::int, (g ->> 'won')::boolean, (j ->> 'firsts')::int > 0, false) and coalesce((g ->> 'players')::int, 4) > 1;
    else
      if tg_argv[0] = 'sudogku' and not ((j ->> 'won')::boolean and (j ->> 'counted')::boolean and coalesce((j ->> 'seconds')::int, 0) >= 20) then return null; end if;
      if tg_argv[0] = 'letterdash' and coalesce((j ->> 'score')::int, 0) <= 0 then return null; end if;
      perform public.jg_brick_play(new.player_id); won := false; r := r || (j ->> 'id');
    end if;
    perform public.jg_give_bricks(new.player_id, 'game', public.jg_brick_rule('game'), r);
    if won then perform public.jg_give_bricks(new.player_id, 'win', public.jg_brick_rule('win'), 'w' || r); end if;
  exception when others then null;   -- a Bricks problem must never stop a game from being saved
  end;
  return null;
end $$;
do $$
declare t record;
begin
  for t in select c.relname as tbl, replace(c.relname, '_game_players', '_games') as games, replace(c.relname, '_game_players', '') as game from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like '%\_game\_players' and to_regclass('public.' || replace(c.relname, '_game_players', '_games')) is not null
  loop
    execute format('drop trigger if exists jg_bricks on public.%I', t.tbl);
    execute format('create constraint trigger jg_bricks after insert on public.%I deferrable initially deferred for each row execute function public.jg_brick_game(%L, %L)', t.tbl, t.game, t.games);
  end loop;
  for t in select * from (values ('dogdoku_results', 'sudogku'), ('letter_dash_solo', 'letterdash')) x (tbl, game) loop
    if to_regclass('public.' || t.tbl) is null then continue; end if;
    execute format('drop trigger if exists jg_bricks on public.%I', t.tbl);
    execute format('create constraint trigger jg_bricks after insert on public.%I deferrable initially deferred for each row execute function public.jg_brick_game(%L, %L)', t.tbl, t.game, '');
  end loop;
end $$;
-- 📬 Turn-based challenges (pinochle/js/duel.js). Word Garden has its own results table, so it isn't here. Each round of a 🔁 match (state.match, matches.sql) pays the smaller round amounts.
create or replace function public.jg_brick_duel() returns trigger language plpgsql security definer set search_path = '' as $$
declare p uuid;
begin
  begin
    if new.game not in ('cryptograms', 'calc-quest', 'bonus-round', 'daily-five', 'treat-tray', 'dogdoku', 'mind-meter', 'two-truths', 'comet-keys', 'mind-match') or new.status <> 'done' or old.status = 'done' or new.state ? 'quit' or (jsonb_array_length(new.state -> 'r') < 2 and not new.state ? 'match') then return null; end if;
    foreach p in array new.players loop
      perform public.jg_brick_play(p);
      perform public.jg_give_bricks(p, 'game', public.jg_brick_rule(case when new.state ? 'match' and new.game <> 'daily-five' then 'round' else 'game' end), 'a:' || new.id);
      if cardinality(new.winners) = 1 and new.winners[1] = p then perform public.jg_give_bricks(p, 'win', public.jg_brick_rule(case when new.state ? 'match' and new.game <> 'daily-five' then 'round_win' else 'win' end), 'wa:' || new.id); end if;
    end loop;
  exception when others then null;
  end;
  return null;
end $$;
-- 🧩 Daily Fours and 🖐️ Daily Five: each day's own puzzle, once each. Daily Five saves guesses (7 is a miss), Daily Fours mistakes (-1 is a miss).
create or replace function public.jg_brick_daily() returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; five boolean := tg_table_name = 'daily_five_progress';
begin
  begin
    for r in select key, value::int as v from jsonb_each_text(new.days) where tg_op = 'INSERT' or not (old.days ? key) loop
      perform public.jg_brick_play(new.player_id);
      perform public.jg_give_bricks(new.player_id, 'daily', public.jg_brick_rule(case when (five and r.v < 7) or (not five and r.v >= 0) then 'daily' else 'daily_try' end), case when five then 'd5:' else 'd:' end || r.key);
    end loop;
  exception when others then null;
  end;
  return null;
end $$;
-- 🧩 One-player games that only keep a small save: a newly finished level or picture pays nothing (nothing checks it), but it
-- counts as finishing a game today, for sending gifts
create or replace function public.jg_brick_solo() returns trigger language plpgsql security definer set search_path = '' as $$
declare a jsonb; b jsonb; k text;
begin
  begin
    if tg_table_name = 'treat_tray_saves' then a := to_jsonb(new) -> 'done'; if tg_op = 'UPDATE' then b := to_jsonb(old) -> 'done'; end if;
    else
      k := case when new.game in ('bonus_round', 'cryptograms', 'calc_quest', 'mystery_colors') then 'done' when new.game = 'comet_keys' then 'lv' when new.game = 'tick_tock_shop' then 'days' when new.game = 'dragon_speller' then 'warm' end;
      if k is null then return null; end if; a := new.data -> k; if tg_op = 'UPDATE' then b := old.data -> k; end if;
    end if;
    if a is not null and a not in ('{}'::jsonb, '0'::jsonb, 'null'::jsonb) and a is distinct from b then perform public.jg_brick_play(new.owner); end if;
  exception when others then null;
  end;
  return null;
end $$;
-- 🏅 Medals, on top of the day's limit. Ones that were already earned when medals were switched on (early) don't pay.
create or replace function public.jg_brick_medal() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    if not new.early then perform public.jg_give_bricks(new.player_id, 'medal', (select public.jg_brick_rule('medal' || least(4, greatest(1, tier))) from public.jg_medal_defs where id = new.medal), 'm:' || new.medal, false); end if;
  exception when others then null;
  end;
  return null;
end $$;
do $$ begin
  if to_regclass('public.jg_async_games') is not null then
    drop trigger if exists jg_bricks on public.jg_async_games; create trigger jg_bricks after update of status on public.jg_async_games for each row execute function public.jg_brick_duel(); end if;
  if to_regclass('public.daily_fours_progress') is not null then
    drop trigger if exists jg_bricks on public.daily_fours_progress; create trigger jg_bricks after insert or update of days on public.daily_fours_progress for each row execute function public.jg_brick_daily(); end if;
  if to_regclass('public.daily_five_progress') is not null then
    drop trigger if exists jg_bricks on public.daily_five_progress; create trigger jg_bricks after insert or update of days on public.daily_five_progress for each row execute function public.jg_brick_daily(); end if;
  if to_regclass('public.jg_small_saves') is not null then
    drop trigger if exists jg_bricks on public.jg_small_saves; create trigger jg_bricks after insert or update of data on public.jg_small_saves for each row execute function public.jg_brick_solo(); end if;
  if to_regclass('public.treat_tray_saves') is not null then
    drop trigger if exists jg_bricks on public.treat_tray_saves; create trigger jg_bricks after insert or update of done on public.treat_tray_saves for each row execute function public.jg_brick_solo(); end if;
  drop trigger if exists jg_bricks on public.jg_medals; create trigger jg_bricks after insert on public.jg_medals for each row execute function public.jg_brick_medal();
end $$;

-- ---------------------------------------------------------------- what the pages ask for
-- Lines older than 60 days become daily totals. Runs with the first visit of a day. Purchases stay, so the Usage page
-- can still say what people buy most of all time.
create or replace function public.jg_brick_tidy() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not pg_try_advisory_xact_lock(760226) then return; end if;
  delete from public.jg_brick_gifts where day < public.jg_brick_today() - 60;
  with gone as (delete from public.jg_brick_log where day < public.jg_brick_today() - 60 and kind not in ('gift', 'medal', 'spend') returning day, kind, n)
  insert into public.jg_brick_days (day, kind, n, times) select day, kind, sum(n), count(*) from gone group by day, kind
  on conflict (day, kind) do update set n = public.jg_brick_days.n + excluded.n, times = public.jg_brick_days.times + excluded.times;
end $$;
-- My Bricks. p_visit: this is a visit to the site, which pays once a day. p_log: with what they came from lately.
create or replace function public.jg_bricks(p_visit boolean default false, p_log boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); w public.jg_bricks; t date := public.jg_brick_today(); fresh boolean; got int := 0;
begin
  if me is null or not exists (select 1 from public.pinochle_players where id = me) then return null; end if;
  fresh := not exists (select 1 from public.jg_bricks where player_id = me); w := public.jg_brick_wallet(me);
  if p_visit then got := public.jg_give_bricks(me, 'visit', public.jg_brick_rule('visit'), 'v:' || t); if got > 0 then perform public.jg_brick_tidy(); end if; select * into w from public.jg_bricks where player_id = me; end if;
  return jsonb_build_object('balance', w.balance, 'earned', w.earned, 'today', case when w.day = t then w.day_n else 0 end, 'cap', public.jg_brick_rule('cap'), 'new', fresh, 'visit', got)
    || case when p_log then jsonb_build_object('rules', (select jsonb_object_agg(key, n) from public.jg_brick_rules),
      'log', (select coalesce(jsonb_agg(x order by (x ->> 'id')::bigint desc), '[]'::jsonb) from (select jsonb_build_object('id', id, 'kind', kind, 'n', n, 'ref', ref, 'at', at) x from public.jg_brick_log where player_id = me order by id desc limit 25) q)) else '{}'::jsonb end;
end $$;
-- ---------------------------------------------------------------- 🎁 gifts from friends (pinochle/js/gifts.js)
-- Once a day to each friend, after finishing any game that day. It costs the sender nothing. The friend has to come and collect it
-- within a day or it's gone, so nobody's Bricks grow while they're away. Up to 50 a day.
-- → { n, cap, played: did I finish a game today, sent: [who I sent one today], got: collected today,
--     waiting: [{ id, from, name, n, until }], back: [{ id, from, name }] gifts from the past day I haven't answered }
create or replace function public.jg_gifts() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then null else jsonb_build_object('n', public.jg_brick_rule('friend'), 'cap', public.jg_brick_rule('friend_cap'),
    'played', exists (select 1 from public.jg_brick_played where player_id = auth.uid() and day = public.jg_brick_today()),
    'sent', (select coalesce(jsonb_agg(to_id), '[]'::jsonb) from public.jg_brick_gifts where from_id = auth.uid() and day = public.jg_brick_today()),
    'got', (select coalesce(sum(n), 0) from public.jg_brick_log where player_id = auth.uid() and day = public.jg_brick_today() and kind = 'friend'),
    'waiting', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'from', g.from_id, 'name', p.name, 'n', g.n, 'until', g.created_at + make_interval(hours => public.jg_brick_rule('friend_hours'))) order by g.created_at), '[]'::jsonb)
      from public.jg_brick_gifts g join public.pinochle_players p on p.id = g.from_id where g.to_id = auth.uid() and g.collected_at is null and g.created_at > now() - make_interval(hours => public.jg_brick_rule('friend_hours'))),
    'back', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'from', g.from_id, 'name', p.name) order by g.collected_at desc), '[]'::jsonb)
      from public.jg_brick_gifts g join public.pinochle_players p on p.id = g.from_id where g.to_id = auth.uid() and g.collected_at > now() - interval '1 day' and public.jg_is_friend(g.from_id, g.to_id)
        and not exists (select 1 from public.jg_brick_gifts x where x.from_id = g.to_id and x.to_id = g.from_id and (x.created_at > g.created_at or x.day = public.jg_brick_today()))
        and not exists (select 1 from public.jg_brick_gifts y where y.from_id = g.from_id and y.to_id = g.to_id and y.collected_at > g.collected_at))) end
$$;
-- → the gift's id, for the notification
create or replace function public.jg_gift_send(p_to uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); t date := public.jg_brick_today(); a int := public.jg_brick_rule('friend'); who text; g uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if p_to is null or p_to = me or not public.jg_is_friend(me, p_to) then raise exception 'You can only send Bricks to friends.'; end if;
  if not exists (select 1 from public.jg_brick_played where player_id = me and day = t) then raise exception 'Finish any game today first. Then you can send Bricks!'; end if;
  select name into who from public.pinochle_players where id = p_to;
  perform pg_advisory_xact_lock(760227, hashtext(p_to::text));
  if exists (select 1 from public.jg_brick_gifts where from_id = me and to_id = p_to and day = t) then raise exception 'You already sent % Bricks today. You can again tomorrow!', who; end if;
  if (select coalesce(sum(n), 0) from public.jg_brick_gifts where to_id = p_to and day = t) + a > public.jg_brick_rule('friend_cap') then raise exception '% already got lots of gifts today. Try again tomorrow!', who; end if;
  insert into public.jg_brick_gifts (from_id, to_id, day, n) values (me, p_to, t, a) returning id into g;
  return g;
end $$;
-- Collect everything that's waiting, oldest first, up to the day's limit. → { got, names, bricks }
create or replace function public.jg_gift_collect() returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); g record; room int; got int := 0; a int; names text[] := '{}';
begin
  if me is null then raise exception 'Sign in first.'; end if;
  perform public.jg_brick_wallet(me);   -- also keeps two devices from collecting at the same moment
  room := public.jg_brick_rule('friend_cap') - (select coalesce(sum(n), 0) from public.jg_brick_log where player_id = me and day = public.jg_brick_today() and kind = 'friend');
  for g in select x.id, x.n, p.name from public.jg_brick_gifts x join public.pinochle_players p on p.id = x.from_id where x.to_id = me and x.collected_at is null and x.created_at > now() - make_interval(hours => public.jg_brick_rule('friend_hours')) order by x.created_at loop
    exit when g.n > room;
    a := public.jg_give_bricks(me, 'friend', g.n, 'f:' || g.id, false); update public.jg_brick_gifts set collected_at = now() where id = g.id;
    room := room - a; got := got + a; names := names || g.name;
  end loop;
  return jsonb_build_object('got', got, 'names', to_jsonb(names), 'bricks', public.jg_bricks());
end $$;
-- 📈 For the owner's Usage page: no names. The balances are as of now; everything else comes once for each of the page's
-- periods (today, the last 7 and 30 days, since Bricks started), so switching periods asks nothing more. Each player's own
-- lines and gifts are kept 60 days, so 'kept' says from when the daily limit and gift numbers are counted.
create or replace function public.jg_bricks_admin() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t date := public.jg_brick_today(); p record; per jsonb := '{}'::jsonb; cap int := public.jg_brick_rule('cap'); fcap int := public.jg_brick_rule('friend_cap');
begin
  if not public.jg_am_owner() then return null; end if;
  for p in select * from (values ('today', t), ('week', t - 6), ('month', t - 29), ('all', null::date)) x (k, f) loop
    per := per || jsonb_build_object(p.k, (
      with e as (select kind, n from public.jg_brick_log where p.f is null or day >= p.f union all select kind, n from public.jg_brick_days where p.f is null or day >= p.f),
      l as (select * from public.jg_brick_log where p.f is null or day >= p.f), g as (select * from public.jg_brick_gifts where p.f is null or day >= p.f)
      select jsonb_build_object(
        'in', (select coalesce(sum(n), 0) from e where kind not in ('gift', 'spend')), 'out', (select coalesce(-sum(n), 0) from e where kind = 'spend'),
        'kinds', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (select kind, sum(n) n from e group by kind) q),
        'top', (select coalesce(jsonb_agg(jsonb_build_array(k, n) order by n desc), '[]'::jsonb) from (select x.key k, sum(x.value::int) n from l, jsonb_each_text(l.items) x where l.kind = 'spend' group by x.key order by 2 desc limit 12) q),
        'capped', (select count(*) from (select 1 from l where kind in ('visit', 'daily', 'game', 'win') group by player_id, day having sum(n) >= cap) x),
        'active', (select count(*) from (select 1 from l where kind not in ('gift', 'friend') group by player_id, day) x),
        'gifts', (select jsonb_build_object('sent', count(*), 'got', count(collected_at), 'gone', count(*) filter (where collected_at is null and created_at <= now() - make_interval(hours => public.jg_brick_rule('friend_hours'))), 'cap', fcap,
          'full', (select count(*) from (select 1 from g group by to_id, day having sum(n) >= fcap) x), 'days', (select count(*) from (select 1 from g group by to_id, day) x)) from g))));
  end loop;
  return jsonb_build_object(
    'wallets', (select count(*) from public.jg_bricks), 'held', (select coalesce(sum(balance), 0) from public.jg_bricks), 'earned', (select coalesce(sum(earned), 0) from public.jg_bricks),
    'middle', (select coalesce(percentile_disc(.5) within group (order by balance), 0) from public.jg_bricks), 'most', (select coalesce(max(balance), 0) from public.jg_bricks), 'cap', cap,
    'since', (select least(min(day), (select min(day) from public.jg_brick_days)) from public.jg_brick_log), 'kept', (select min(day) from public.jg_brick_log where kind not in ('gift', 'medal', 'spend')),
    'periods', per,
    -- the same as before periods came, for a Usage page opened before this update
    'kinds', per -> 'month' -> 'kinds', 'top', per -> 'all' -> 'top', 'capped', per -> 'week' -> 'capped', 'active', per -> 'week' -> 'active', 'gifts', per -> 'month' -> 'gifts',
    'days', jsonb_build_array(jsonb_build_object('in', per -> 'month' -> 'in', 'out', per -> 'month' -> 'out')));
end $$;
revoke all on function public.jg_brick_today(), public.jg_brick_rule(text), public.jg_brick_wallet(uuid), public.jg_give_bricks(uuid, text, int, text, boolean), public.jg_brick_game(), public.jg_brick_duel(), public.jg_brick_daily(), public.jg_brick_medal(), public.jg_brick_tidy(), public.jg_brick_play(uuid), public.jg_brick_solo(), public.jg_gifts(), public.jg_gift_send(uuid), public.jg_gift_collect(), public.jg_bricks(boolean, boolean), public.jg_bricks_admin() from public, anon, authenticated;
grant execute on function public.jg_gifts(), public.jg_gift_send(uuid), public.jg_gift_collect(), public.jg_bricks(boolean, boolean), public.jg_bricks_admin() to authenticated;
