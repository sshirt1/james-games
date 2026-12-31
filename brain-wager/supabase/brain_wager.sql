-- 💡 Brain Wager: take-your-time quizzes, tournaments, stats, medals and the "don't ask the same question again" list.
-- (Live games run in the players' browsers like the other online games; only their results come here.)
--
-- Uses the James Games accounts (pinochle_players from pinochle/supabase/pinochle.sql) and jg_can_see /
-- jg_hidden_from_me (stats/supabase/friends_only.sql, hide_me_friends.sql). Medals need stats/supabase/medals.sql.
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.
-- Then run brain-wager/supabase/brain_wager_cron.sql (new rounds' notifications and closing rounds every 5 minutes).
--
-- A take-your-time quiz is an "event" with 1 round; a tournament is an event with several rounds that open on a
-- schedule. The host's device picks the questions (from brain-wager/questions.js) when it makes the event, and they're
-- kept here with their answers, which nobody can read directly: each player gets one question at a time from
-- brain_wager_serve(), the clock starts then, and brain_wager_answer() grades it here (brain_wager_match follows the
-- same rules as isRight() in brain-wager/engine.js), then shows the right answer and everyone's answers so far.

-- ---------------------------------------------------------------- tables
create table if not exists public.brain_wager_events (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  host uuid not null references public.pinochle_players (id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('quiz', 'tournament')),
  level text not null default 'mix' check (level in ('mix', 'kids')),
  n int not null check (n in (10, 15, 20)),            -- questions in each round
  secs int not null check (secs between 10 and 300),   -- time for each question
  rounds int not null check (rounds between 1 and 12),
  every_hours int not null default 0,                  -- a tournament: a new round every … hours
  open_hours int not null check (open_hours between 1 and 720),   -- each round stays open … hours
  champ text not null default 'total' check (champ in ('total', 'drop')),   -- drop: each player's lowest round doesn't count
  created_at timestamptz not null default now(),
  ends_at timestamptz not null,                        -- when the last round closes
  settled_at timestamptz,                              -- the champion was crowned
  champions uuid[] not null default '{}',
  deleted boolean not null default false
);
create table if not exists public.brain_wager_players (
  event_id uuid not null references public.brain_wager_events (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (event_id, player_id)
);
create index if not exists brain_wager_players_p on public.brain_wager_players (player_id);
create table if not exists public.brain_wager_rounds (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.brain_wager_events (id) on delete cascade,
  no int not null,                    -- 1, 2, 3…
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  questions jsonb not null,           -- [{ id, cat, q, a: [answers] }]
  pushed_at timestamptz,              -- 🔔 "a new round is ready" was sent
  reminded_at timestamptz,            -- 🔔 "it closes soon" was sent
  settled_at timestamptz,             -- its results were saved for stats
  unique (event_id, no)
);
create table if not exists public.brain_wager_answers (
  round_id uuid not null references public.brain_wager_rounds (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  idx int not null,                   -- which question (0…)
  served_at timestamptz not null default now(),
  answered_at timestamptz,
  answer text,
  conf int,                           -- how sure: the points it's worth if right
  ok boolean not null default false,
  pts int not null default 0,
  timeout boolean not null default false,
  challenge text check (challenge in ('asked', 'yes', 'no')),   -- ⚖️ asked the host to check it
  primary key (round_id, player_id, idx)
);
-- Questions each account has been asked (live games too), so new games ask new ones.
create table if not exists public.brain_wager_seen (
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  qid text not null,
  at timestamptz not null default now(),
  primary key (player_id, qid)
);
-- Results, for stats, standings and medals: one row per player for each live game, game alone, and finished round.
create table if not exists public.brain_wager_games (
  id text primary key,
  kind text not null check (kind in ('live', 'solo', 'round')),
  event_id uuid references public.brain_wager_events (id) on delete cascade,
  players int not null,
  rounds int not null default 1,
  questions int not null,             -- in each round
  seconds int not null,
  started_at timestamptz,
  ended_at timestamptz not null default now(),
  reported_by uuid references public.pinochle_players (id) on delete set null
);
create table if not exists public.brain_wager_game_players (
  game_id text not null references public.brain_wager_games (id) on delete cascade,
  seat int not null,
  player_id uuid references public.pinochle_players (id) on delete set null,   -- null = a guest
  name text not null,
  score int not null default 0,
  place int not null default 1,
  correct int not null default 0,
  asked int not null default 0,       -- questions answered
  perfect int not null default 0,     -- rounds with every answer right
  primary key (game_id, seat)
);
create index if not exists brain_wager_gp_player on public.brain_wager_game_players (player_id);

-- Nobody reads or writes these tables directly: only through the functions below.
alter table public.brain_wager_events enable row level security;
alter table public.brain_wager_players enable row level security;
alter table public.brain_wager_rounds enable row level security;
alter table public.brain_wager_answers enable row level security;
alter table public.brain_wager_seen enable row level security;
alter table public.brain_wager_games enable row level security;
alter table public.brain_wager_game_players enable row level security;

-- ---------------------------------------------------------------- checking answers (same rules as engine.js)
create or replace function public.brain_wager_norm(t text)
returns text
language plpgsql immutable set search_path = public as $$
declare
  s text;
  w text[];
  outw text[] := '{}';
  tok text;
  cur int := null;
  total int := 0;
  small jsonb := '{"zero":0,"one":1,"two":2,"three":3,"four":4,"five":5,"six":6,"seven":7,"eight":8,"nine":9,"ten":10,"eleven":11,"twelve":12,"thirteen":13,"fourteen":14,"fifteen":15,"sixteen":16,"seventeen":17,"eighteen":18,"nineteen":19}';
  tens jsonb := '{"twenty":20,"thirty":30,"forty":40,"fourty":40,"fifty":50,"sixty":60,"seventy":70,"eighty":80,"ninety":90}';
begin
  s := regexp_replace(normalize(coalesce(t, ''), NFD), '[\u0300-\u036f]', '', 'g');
  s := lower(s);
  s := replace(s, '&', ' and ');
  s := regexp_replace(s, '[''’‘`´]', '', 'g');
  s := btrim(regexp_replace(s, '[^a-z0-9]+', ' ', 'g'));
  if s = '' then return ''; end if;
  w := string_to_array(s, ' ');
  foreach tok in array w loop
    if small ? tok then
      if cur is not null and cur % 10 = 0 and cur >= 20 and (small ->> tok)::int < 10 then cur := cur + (small ->> tok)::int;
      else
        if cur is not null then outw := outw || (total + cur)::text; total := 0; end if;
        cur := (small ->> tok)::int;
      end if;
    elsif tens ? tok then
      if cur is not null then outw := outw || (total + cur)::text; total := 0; end if;
      cur := (tens ->> tok)::int;
    elsif tok = 'hundred' and cur is not null then cur := cur * 100;
    elsif tok = 'thousand' and cur is not null then total := total + cur * 1000; cur := 0;
    elsif tok = 'and' and cur is not null and cur >= 100 then null;
    else
      if cur is not null then outw := outw || (total + cur)::text; cur := null; total := 0; end if;
      outw := outw || tok;
    end if;
  end loop;
  if cur is not null then outw := outw || (total + cur)::text; end if;
  if array_length(outw, 1) > 1 and outw[1] in ('the', 'a', 'an') then outw := outw[2:]; end if;
  return array_to_string(outw, ' ');
end $$;

create or replace function public.brain_wager_typos(a text, b text)
returns int
language plpgsql immutable as $$
declare
  n int := length(a); m int := length(b);
  p2 int[]; p1 int[]; cur int[];
  i int; j int; v int;
begin
  if a = b then return 0; end if;
  if n = 0 then return m; end if;
  if m = 0 then return n; end if;
  p1 := array(select generate_series(0, m));
  for i in 1..n loop
    cur := array[i];
    for j in 1..m loop
      v := least(p1[j + 1] + 1, cur[j] + 1, p1[j] + case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end);
      if p2 is not null and i > 1 and j > 1 and substr(a, i, 1) = substr(b, j - 1, 1) and substr(a, i - 1, 1) = substr(b, j, 1) then
        v := least(v, p2[j - 1] + 1);
      end if;
      cur := cur || v;
    end loop;
    p2 := p1; p1 := cur;
  end loop;
  return p1[m + 1];
end $$;

create or replace function public.brain_wager_match(ans text, accepted jsonb)
returns boolean
language plpgsql immutable set search_path = public as $$
declare
  a text := replace(brain_wager_norm(ans), ' ', '');
  b text;
  x jsonb;
begin
  if a = '' then return false; end if;
  for x in select * from jsonb_array_elements(coalesce(accepted, '[]'::jsonb)) loop
    b := replace(brain_wager_norm(x #>> '{}'), ' ', '');
    if b = '' then continue; end if;
    if a = b then return true; end if;
    if a ~ '[0-9]' or b ~ '[0-9]' then continue; end if;
    if a = b || 's' or b = a || 's' or a = b || 'es' or b = a || 'es' then return true; end if;
    if brain_wager_typos(a, b) <= (case when length(b) <= 4 then 0 when length(b) <= 7 then 1 when length(b) <= 11 then 2 else 3 end) then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- ---------------------------------------------------------------- helpers
create or replace function public.brain_wager_new_code()
returns text
language plpgsql volatile set search_path = public as $$
declare c text; k int;
begin
  loop
    c := '';
    for k in 1..6 loop c := c || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1); end loop;
    exit when not exists (select 1 from brain_wager_events where code = c);
  end loop;
  return c;
end $$;

create or replace function public.brain_wager_member(p_event uuid, p uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from brain_wager_players where event_id = p_event and player_id = p);
$$;

-- A round's state for one player: 'soon', 'open' or 'closed'.
create or replace function public.brain_wager_status(r public.brain_wager_rounds)
returns text
language sql stable as $$
  select case when now() < r.opens_at then 'soon' when now() < r.closes_at then 'open' else 'closed' end;
$$;

-- Questions a player ran out of time on (they left, or never answered) are closed as 0, using their smallest number left.
create or replace function public.brain_wager_finish_late(p_round uuid, p uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  rw record;
  secs int;
  n int;
  closes timestamptz;
  c int;
begin
  select e.secs, e.n, r.closes_at into secs, n, closes from brain_wager_rounds r join brain_wager_events e on e.id = r.event_id where r.id = p_round;
  for rw in select * from brain_wager_answers a where a.round_id = p_round and a.answered_at is null and (p is null or a.player_id = p)
            and (a.served_at + make_interval(secs => secs + 5) < now() or closes < now()) order by a.player_id, a.idx loop
    select min(g) into c from generate_series(1, n) g
      where g not in (select x.conf from brain_wager_answers x where x.round_id = p_round and x.player_id = rw.player_id and x.conf is not null);
    update brain_wager_answers set answered_at = now(), answer = coalesce(answer, ''), conf = c, ok = false, pts = 0, timeout = true
      where round_id = p_round and player_id = rw.player_id and idx = rw.idx;
  end loop;
end $$;

-- Saves (or re-saves, after a ⚖️ check changes a score) a closed round's results for stats and medals.
create or replace function public.brain_wager_write_round(p_round uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  e record;
  gid text := 'r-' || p_round::text;
  np int;
begin
  select * into r from brain_wager_rounds where id = p_round;
  select * into e from brain_wager_events where id = r.event_id;
  if r.id is null or now() < r.closes_at then return; end if;
  perform brain_wager_finish_late(p_round);
  select count(distinct player_id) into np from brain_wager_answers where round_id = p_round;
  if np = 0 then update brain_wager_rounds set settled_at = coalesce(settled_at, now()) where id = p_round; return; end if;
  insert into brain_wager_games (id, kind, event_id, players, rounds, questions, seconds, started_at, ended_at)
  values (gid, 'round', e.id, np, 1, e.n, e.secs, r.opens_at, r.closes_at)
  on conflict (id) do update set players = excluded.players;
  with s as (
    select a.player_id, sum(a.pts)::int as score, count(*) filter (where a.ok)::int as correct, count(*)::int as asked
    from brain_wager_answers a where a.round_id = p_round group by a.player_id
  ), placed as (
    select s.*, (rank() over (order by score desc))::int as place, (row_number() over (order by score desc, player_id))::int - 1 as seat from s
  )
  insert into brain_wager_game_players (game_id, seat, player_id, name, score, place, correct, asked, perfect)
  select gid, p.seat, p.player_id, coalesce(pl.name, 'Player'), p.score, p.place, p.correct, p.asked, case when p.correct = e.n then 1 else 0 end
  from placed p left join pinochle_players pl on pl.id = p.player_id
  on conflict (game_id, seat) do update set player_id = excluded.player_id, name = excluded.name, score = excluded.score,
    place = excluded.place, correct = excluded.correct, asked = excluded.asked, perfect = excluded.perfect;
  delete from brain_wager_game_players where game_id = gid and seat >= np;
  update brain_wager_rounds set settled_at = coalesce(settled_at, now()) where id = p_round;
end $$;

-- Every player's score in every round that has opened: { "<player id>": [round 1, round 2, …] } (missed = 0).
create or replace function public.brain_wager_scores(p_event uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(p.player_id, (
    select coalesce(jsonb_agg(coalesce((select sum(a.pts) from brain_wager_answers a where a.round_id = r.id and a.player_id = p.player_id), 0) order by r.no), '[]'::jsonb)
    from brain_wager_rounds r where r.event_id = p_event and r.opens_at <= now())), '{}'::jsonb)
  from brain_wager_players p where p.event_id = p_event;
$$;

-- Crowns the champion once every round has closed: most points (or most with each player's lowest round left out),
-- then most rounds won (top score in a round, ties count for everyone at the top). Still tied: they share it.
create or replace function public.brain_wager_crown(p_event uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  e record;
  sc jsonb;
  best int[];
  k int;
  champs uuid[];
begin
  select * into e from brain_wager_events where id = p_event;
  if e.id is null or e.ends_at > now() then return; end if;
  sc := brain_wager_scores(p_event);
  best := array(select coalesce(max((v ->> (g - 1))::int), 0) from generate_series(1, e.rounds) g, jsonb_each(sc) t(k, v) group by g order by g);
  with rows as (
    select t.k::uuid as id,
      (select sum((x)::int) from jsonb_array_elements_text(t.v) x) as total,
      (select min((x)::int) from jsonb_array_elements_text(t.v) x) as low,
      (select count(*) from jsonb_array_elements_text(t.v) with ordinality y(x, i) where (x)::int > 0 and (x)::int = best[i]) as wins
    from jsonb_each(sc) t(k, v)
  ), counted as (
    select id, case when e.champ = 'drop' and e.rounds >= 2 then total - low else total end as pts, wins from rows
  )
  select coalesce(array_agg(id), '{}') into champs from counted c
    where (c.pts, c.wins) = (select pts, wins from counted order by pts desc, wins desc limit 1) and c.pts > 0;
  update brain_wager_events set settled_at = coalesce(settled_at, now()), champions = champs where id = p_event;
end $$;

-- Closes rounds and tournaments that are over (run by brain_wager_cron.sql every 5 minutes, and whenever an event is opened).
create or replace function public.brain_wager_settle(p_event uuid default null)
returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select rd.id from brain_wager_rounds rd join brain_wager_events e on e.id = rd.event_id
           where rd.settled_at is null and rd.closes_at <= now() and not e.deleted and (p_event is null or rd.event_id = p_event) limit 200 loop
    perform brain_wager_write_round(r.id); n := n + 1;
  end loop;
  for r in select id from brain_wager_events where settled_at is null and ends_at <= now() and not deleted and (p_event is null or id = p_event) limit 200 loop
    perform brain_wager_crown(r.id); n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- making and joining
-- p: { name, kind: 'quiz'|'tournament', level, n, secs, rounds, everyHours, openHours, champ, startsAt (optional),
--      questions: [[{ id, cat, q, a: [...] }, …] for each round] }  →  { id, code }
create or replace function public.brain_wager_create(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  k text := p ->> 'kind';
  n int := (p ->> 'n')::int;
  secs int := (p ->> 'secs')::int;
  nr int := coalesce((p ->> 'rounds')::int, 1);
  every int := coalesce((p ->> 'everyHours')::int, 0);
  open int := (p ->> 'openHours')::int;
  starts timestamptz := coalesce(nullif(p ->> 'startsAt', '')::timestamptz, now());
  qs jsonb := p -> 'questions';
  eid uuid;
  c text;
  i int;
  rq jsonb;
  q jsonb;
  clean jsonb;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not exists (select 1 from pinochle_players where id = me) then raise exception 'Sign in first.'; end if;
  if k not in ('quiz', 'tournament') then raise exception 'Bad kind.'; end if;
  if n not in (10, 15, 20) or secs not between 10 and 300 then raise exception 'Bad settings.'; end if;
  if k = 'quiz' then nr := 1; every := 0; end if;
  if nr not between 1 and 12 or open not between 1 and 720 or (nr > 1 and (every < open or every > 720)) then raise exception 'Bad schedule.'; end if;
  if starts < now() - interval '5 minutes' or starts > now() + interval '30 days' then raise exception 'Bad start time.'; end if;
  if jsonb_typeof(qs) <> 'array' or jsonb_array_length(qs) <> nr then raise exception 'Bad questions.'; end if;
  if (select count(*) from brain_wager_events where host = me and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'That’s a lot of quizzes in an hour. Try again later.';
  end if;
  c := brain_wager_new_code();
  insert into brain_wager_events (code, host, name, kind, level, n, secs, rounds, every_hours, open_hours, champ, ends_at)
  values (c, me, left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Brain Wager'), 40), k,
    case when p ->> 'level' = 'kids' then 'kids' else 'mix' end, n, secs, nr, every, open,
    case when p ->> 'champ' = 'drop' then 'drop' else 'total' end,
    starts + make_interval(hours => every * (nr - 1) + open))
  returning id into eid;
  for i in 0..nr - 1 loop
    rq := qs -> i;
    if jsonb_typeof(rq) <> 'array' or jsonb_array_length(rq) <> n then raise exception 'Bad questions.'; end if;
    clean := '[]'::jsonb;
    for q in select * from jsonb_array_elements(rq) loop
      if jsonb_typeof(q -> 'a') <> 'array' or jsonb_array_length(q -> 'a') not between 1 and 12 or length(coalesce(q ->> 'q', '')) not between 3 and 400 then
        raise exception 'Bad question.';
      end if;
      clean := clean || jsonb_build_array(jsonb_build_object('id', left(q ->> 'id', 20), 'cat', left(q ->> 'cat', 20), 'q', q ->> 'q',
        'a', (select jsonb_agg(left(x, 80)) from jsonb_array_elements_text(q -> 'a') x)));
    end loop;
    insert into brain_wager_rounds (event_id, no, opens_at, closes_at, questions)
    values (eid, i + 1, starts + make_interval(hours => every * i), starts + make_interval(hours => every * i + open), clean);
  end loop;
  insert into brain_wager_players (event_id, player_id) values (eid, me);
  return jsonb_build_object('id', eid, 'code', c);
end $$;

-- What an invite link shows before joining.
create or replace function public.brain_wager_peek(p_code text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', e.id, 'code', e.code, 'name', e.name, 'kind', e.kind, 'level', e.level, 'n', e.n, 'secs', e.secs,
    'rounds', e.rounds, 'everyHours', e.every_hours, 'openHours', e.open_hours, 'endsAt', e.ends_at, 'settled', e.settled_at is not null,
    'host', (select name from pinochle_players where id = e.host),
    'players', (select count(*) from brain_wager_players where event_id = e.id),
    'joined', brain_wager_member(e.id, auth.uid()))
  from brain_wager_events e where e.code = upper(btrim(p_code)) and not e.deleted;
$$;

create or replace function public.brain_wager_join(p_code text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); e record;
begin
  if me is null or not exists (select 1 from pinochle_players where id = me) then raise exception 'Sign in first.'; end if;
  select * into e from brain_wager_events where code = upper(btrim(p_code)) and not deleted;
  if e.id is null then raise exception 'No quiz has that code. Check the code and try again.'; end if;
  if e.settled_at is not null then raise exception 'That quiz is over.'; end if;
  if (select count(*) from brain_wager_players where event_id = e.id) >= 200 and not brain_wager_member(e.id, me) then raise exception 'That quiz is full.'; end if;
  insert into brain_wager_players (event_id, player_id) values (e.id, me) on conflict do nothing;
  return e.id;
end $$;

create or replace function public.brain_wager_leave(p_event uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from brain_wager_events where id = p_event and host = auth.uid()) then raise exception 'The host can’t leave. You can delete the quiz instead.'; end if;
  delete from brain_wager_players where event_id = p_event and player_id = auth.uid();
end $$;

create or replace function public.brain_wager_delete(p_event uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update brain_wager_events set deleted = true where id = p_event and host = auth.uid();
  if not found then raise exception 'Only the host can delete it.'; end if;
end $$;

-- ---------------------------------------------------------------- one quiz or tournament
create or replace function public.brain_wager_event(p_code text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  e record;
begin
  select * into e from brain_wager_events where code = upper(btrim(p_code)) and not deleted;
  if e.id is null then return null; end if;
  if not brain_wager_member(e.id, me) then return jsonb_build_object('joined', false) || brain_wager_peek(e.code); end if;
  perform brain_wager_settle(e.id);
  select * into e from brain_wager_events where id = e.id;
  return jsonb_build_object('joined', true, 'id', e.id, 'code', e.code, 'name', e.name, 'kind', e.kind, 'level', e.level, 'n', e.n, 'secs', e.secs,
    'rounds', e.rounds, 'everyHours', e.every_hours, 'openHours', e.open_hours, 'champ', e.champ, 'createdAt', e.created_at, 'endsAt', e.ends_at,
    'settled', e.settled_at is not null, 'champions', to_jsonb(e.champions),
    'host', jsonb_build_object('id', e.host, 'name', (select name from pinochle_players where id = e.host)), 'isHost', e.host = me,
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id', pl.id, 'name', pl.name, 'avatar', pl.avatar) order by bp.joined_at), '[]'::jsonb)
                from brain_wager_players bp join pinochle_players pl on pl.id = bp.player_id where bp.event_id = e.id),
    'roundList', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'no', r.no, 'opensAt', r.opens_at, 'closesAt', r.closes_at,
        'status', brain_wager_status(r),
        'answered', (select count(*) from brain_wager_answers a where a.round_id = r.id and a.player_id = me and a.answered_at is not null),
        'myScore', (select coalesce(sum(pts), 0) from brain_wager_answers a where a.round_id = r.id and a.player_id = me),
        'finished', (select count(*) from (select a.player_id from brain_wager_answers a where a.round_id = r.id and a.answered_at is not null
                     group by a.player_id having count(*) = e.n) f)) order by r.no), '[]'::jsonb)
                  from brain_wager_rounds r where r.event_id = e.id),
    'scores', brain_wager_scores(e.id),
    -- ⚖️ answers players asked the host to check: only rounds the host has finished (or that are over)
    'checks', case when e.host <> me then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object('round', r.id, 'no', r.no, 'idx', a.idx, 'player', a.player_id, 'name', pl.name,
        'answer', a.answer, 'conf', a.conf, 'q', r.questions -> a.idx ->> 'q', 'right', r.questions -> a.idx -> 'a' -> 0) order by r.no, a.idx), '[]'::jsonb)
      from brain_wager_answers a join brain_wager_rounds r on r.id = a.round_id join pinochle_players pl on pl.id = a.player_id
      where r.event_id = e.id and a.challenge = 'asked'
        and (now() >= r.closes_at or (select count(*) from brain_wager_answers h where h.round_id = r.id and h.player_id = me and h.answered_at is not null) = e.n)) end,
    'waitingChecks', (select count(*) from brain_wager_answers a join brain_wager_rounds r on r.id = a.round_id where r.event_id = e.id and a.challenge = 'asked'));
end $$;

-- ---------------------------------------------------------------- playing a round
-- The next question for me (and its clock starts now), the one I'm in the middle of, or { done: true }.
create or replace function public.brain_wager_serve(p_round uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  r record;
  e record;
  cur record;
  k int;
begin
  select * into r from brain_wager_rounds where id = p_round;
  if r.id is null then raise exception 'Unknown round.'; end if;
  select * into e from brain_wager_events where id = r.event_id and not deleted;
  if e.id is null or not brain_wager_member(e.id, me) then raise exception 'Join the quiz first.'; end if;
  if now() < r.opens_at then raise exception 'This round isn’t open yet.'; end if;
  if now() >= r.closes_at then return jsonb_build_object('closed', true); end if;
  perform brain_wager_finish_late(p_round, me);
  select * into cur from brain_wager_answers where round_id = p_round and player_id = me and answered_at is null order by idx limit 1;
  if cur.idx is null then
    select count(*) into k from brain_wager_answers where round_id = p_round and player_id = me;
    if k >= e.n then
      return jsonb_build_object('done', true, 'score', (select coalesce(sum(pts), 0) from brain_wager_answers where round_id = p_round and player_id = me));
    end if;
    insert into brain_wager_answers (round_id, player_id, idx) values (p_round, me, k) returning * into cur;
  end if;
  return jsonb_build_object('idx', cur.idx, 'n', e.n, 'secs', e.secs,
    'left', greatest(0, round(extract(epoch from (cur.served_at + make_interval(secs => e.secs) - now())) * 1000)),
    'q', r.questions -> cur.idx ->> 'q', 'cat', r.questions -> cur.idx ->> 'cat',
    'used', (select coalesce(jsonb_agg(conf order by idx), '[]'::jsonb) from brain_wager_answers where round_id = p_round and player_id = me and conf is not null),
    'score', (select coalesce(sum(pts), 0) from brain_wager_answers where round_id = p_round and player_id = me));
end $$;

-- One question's answer, as I see it after answering: the right answers, mine, and everyone else's who has answered it.
create or replace function public.brain_wager_reveal(p_round uuid, p_idx int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  r record;
  e record;
begin
  select * into r from brain_wager_rounds where id = p_round;
  select * into e from brain_wager_events where id = r.event_id;
  if e.id is null or not brain_wager_member(e.id, me) then raise exception 'Join the quiz first.'; end if;
  if now() < r.closes_at and not exists (select 1 from brain_wager_answers where round_id = p_round and player_id = me and idx = p_idx and answered_at is not null) then
    raise exception 'Answer it first.';
  end if;
  return jsonb_build_object('idx', p_idx, 'n', e.n, 'q', r.questions -> p_idx ->> 'q', 'cat', r.questions -> p_idx ->> 'cat', 'right', r.questions -> p_idx -> 'a',
    'answers', (select coalesce(jsonb_agg(jsonb_build_object('id', a.player_id, 'name', case when jg_hidden_from_me(a.player_id) and a.player_id <> me then '🙈 Hidden' else pl.name end,
        'answer', a.answer, 'conf', a.conf, 'ok', a.ok, 'pts', a.pts, 'timeout', a.timeout, 'challenge', a.challenge)
        order by (a.player_id = me) desc, a.pts desc, a.answered_at), '[]'::jsonb)
      from brain_wager_answers a join pinochle_players pl on pl.id = a.player_id
      where a.round_id = p_round and a.idx = p_idx and a.answered_at is not null),
    'score', (select coalesce(sum(pts), 0) from brain_wager_answers where round_id = p_round and player_id = me));
end $$;

-- My answer (with how sure I am) to the question I was served. Late answers count as 0.
create or replace function public.brain_wager_answer(p_round uuid, p_idx int, p_answer text, p_conf int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  r record;
  e record;
  cur record;
  c int := p_conf;
  late boolean;
  good boolean;
begin
  select * into r from brain_wager_rounds where id = p_round;
  select * into e from brain_wager_events where id = r.event_id and not deleted;
  if e.id is null or not brain_wager_member(e.id, me) then raise exception 'Join the quiz first.'; end if;
  select * into cur from brain_wager_answers where round_id = p_round and player_id = me and idx = p_idx;
  if cur.idx is null then raise exception 'That question wasn’t asked yet.'; end if;
  if cur.answered_at is null then
    late := now() > cur.served_at + make_interval(secs => e.secs + 5) or now() > r.closes_at + interval '5 seconds';
    if c is null or c not between 1 and e.n or exists (select 1 from brain_wager_answers where round_id = p_round and player_id = me and conf = c) then
      select min(g) into c from generate_series(1, e.n) g
        where g not in (select x.conf from brain_wager_answers x where x.round_id = p_round and x.player_id = me and x.conf is not null);
    end if;
    good := not late and brain_wager_match(p_answer, r.questions -> p_idx -> 'a');
    update brain_wager_answers set answered_at = now(), answer = left(coalesce(p_answer, ''), 60), conf = c, ok = good,
      pts = case when good then c else 0 end, timeout = late
      where round_id = p_round and player_id = me and idx = p_idx;
    insert into brain_wager_seen (player_id, qid) values (me, r.questions -> p_idx ->> 'id')
      on conflict (player_id, qid) do update set at = now();
  end if;
  return brain_wager_reveal(p_round, p_idx);
end $$;

-- Every question of a round I've answered (all of them once the round is over), for looking back at it.
create or replace function public.brain_wager_review(p_round uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  r record;
  k int;
  out jsonb := '[]'::jsonb;
begin
  select * into r from brain_wager_rounds where id = p_round;
  if r.id is null or not brain_wager_member(r.event_id, me) then raise exception 'Join the quiz first.'; end if;
  for k in 0..jsonb_array_length(r.questions) - 1 loop
    if now() >= r.closes_at or exists (select 1 from brain_wager_answers where round_id = p_round and player_id = me and idx = k and answered_at is not null) then
      out := out || jsonb_build_array(brain_wager_reveal(p_round, k));
    end if;
  end loop;
  return out;
end $$;

-- ⚖️ "I was right": ask the host to check an answer the game marked wrong.
create or replace function public.brain_wager_challenge(p_round uuid, p_idx int)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update brain_wager_answers set challenge = 'asked'
    where round_id = p_round and player_id = auth.uid() and idx = p_idx and answered_at is not null and not ok
      and btrim(coalesce(answer, '')) <> '' and challenge is null;
  if not found then raise exception 'That answer can’t be checked.'; end if;
end $$;

-- The host answers a ⚖️ check, once they've finished that round themselves (or it's over).
-- Yes: the answer counts, and so does the same answer from anyone else.
create or replace function public.brain_wager_judge(p_round uuid, p_player uuid, p_idx int, p_yes boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  r record;
  e record;
  x record;
begin
  select * into r from brain_wager_rounds where id = p_round;
  select * into e from brain_wager_events where id = r.event_id;
  if e.id is null or e.host <> me then raise exception 'Only the host can check answers.'; end if;
  if now() < r.closes_at and (select count(*) from brain_wager_answers where round_id = p_round and player_id = me and answered_at is not null) < e.n then
    raise exception 'Finish this round yourself first, then you can check answers.';
  end if;
  select * into x from brain_wager_answers where round_id = p_round and player_id = p_player and idx = p_idx;
  if x.idx is null then raise exception 'Unknown answer.'; end if;
  if p_yes then
    update brain_wager_answers a set ok = true, pts = a.conf, challenge = case when a.player_id = p_player or a.challenge is not null then 'yes' else a.challenge end
      where a.round_id = p_round and a.idx = p_idx and not a.ok and a.answered_at is not null and not a.timeout
        and replace(brain_wager_norm(a.answer), ' ', '') = replace(brain_wager_norm(x.answer), ' ', '') and brain_wager_norm(a.answer) <> '';
  else
    update brain_wager_answers set challenge = 'no' where round_id = p_round and player_id = p_player and idx = p_idx;
  end if;
  if r.settled_at is not null then perform brain_wager_write_round(p_round); end if;
  if e.settled_at is not null then perform brain_wager_crown(e.id); end if;
end $$;

-- My quizzes and tournaments that aren't long over, for the menu and the home page:
-- [{ code, name, kind, isHost, round: { id, no, status, closesAt, opensAt, answered, done }, rounds, checks, settled, champions }]
create or replace function public.brain_wager_mine()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(x order by (x ->> 'sort')), '[]'::jsonb) from (
    select jsonb_build_object('code', e.code, 'name', e.name, 'kind', e.kind, 'isHost', e.host = me, 'rounds', e.rounds, 'n', e.n,
      'settled', e.settled_at is not null or e.ends_at <= now(), 'champions', to_jsonb(e.champions), 'endsAt', e.ends_at,
      'host', (select name from pinochle_players where id = e.host),
      'round', (select jsonb_build_object('id', r.id, 'no', r.no, 'status', brain_wager_status(r), 'opensAt', r.opens_at, 'closesAt', r.closes_at,
          'answered', (select count(*) from brain_wager_answers a where a.round_id = r.id and a.player_id = me and a.answered_at is not null))
        from brain_wager_rounds r where r.event_id = e.id and r.closes_at > now() order by r.no limit 1),
      'checks', case when e.host = me then (select count(*) from brain_wager_answers a join brain_wager_rounds r on r.id = a.round_id
        where r.event_id = e.id and a.challenge = 'asked') else 0 end,
      'sort', to_char(coalesce((select min(r.closes_at) from brain_wager_rounds r where r.event_id = e.id and r.closes_at > now()), e.ends_at + interval '100 years'), 'YYYYMMDDHH24MISS')) as x
    from brain_wager_events e join brain_wager_players p on p.event_id = e.id and p.player_id = me
    where not e.deleted and e.ends_at > now() - interval '7 days') s);
end $$;

-- ---------------------------------------------------------------- live games and games on one device
-- Questions these accounts were asked in the last year: { "<question id>": <when, ms> }, so a new game asks new ones.
create or replace function public.brain_wager_seen_ids(p_ids uuid[])
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(qid, extract(epoch from at) * 1000), '{}'::jsonb) from (
    select qid, max(at) as at from brain_wager_seen
    where player_id = any (p_ids[1:20]) and at > now() - interval '365 days'
      and auth.uid() is not null
    group by qid) s;
$$;

-- A finished live game (or one alone): any signed-in player in it may report it; the first report wins.
-- g: { id, online, rounds, n, secs, startedAt, qids: [...], players: [{ userId, name, score, place, correct, asked, perfect }] }
create or replace function public.brain_wager_report_game(g jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  gid text := g ->> 'id';
  n int := jsonb_array_length(coalesce(g -> 'players', '[]'));
  p jsonb;
  i int;
  pid uuid;
  found_me boolean := false;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if gid is null or gid !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'Bad game id.'; end if;
  if n not between 1 and 12 then raise exception 'Need 1 to 12 players.'; end if;
  for i in 0..n - 1 loop
    pid := nullif(g -> 'players' -> i ->> 'userId', '')::uuid;
    if pid is not null and not exists (select 1 from pinochle_players where id = pid) then raise exception 'Unknown player account.'; end if;
    if pid = me then found_me := true; end if;
  end loop;
  if not found_me then raise exception 'You can only report games you played in.'; end if;
  if exists (select 1 from brain_wager_games where id = gid) then return jsonb_build_object('ok', true, 'duplicate', true); end if;
  insert into brain_wager_games (id, kind, players, rounds, questions, seconds, started_at, reported_by)
  values (gid, case when n = 1 then 'solo' else 'live' end, n,
    least(greatest(coalesce((g ->> 'rounds')::int, 1), 1), 12), least(greatest(coalesce((g ->> 'n')::int, 10), 1), 20),
    least(greatest(coalesce((g ->> 'secs')::int, 30), 5), 600),
    case when (g ->> 'startedAt') ~ '^[0-9]+$' then to_timestamp((g ->> 'startedAt')::bigint / 1000.0) end, me);
  for i in 0..n - 1 loop
    p := g -> 'players' -> i;
    pid := nullif(p ->> 'userId', '')::uuid;
    insert into brain_wager_game_players (game_id, seat, player_id, name, score, place, correct, asked, perfect)
    values (gid, i, pid, left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Guest'), 24),
      least(greatest(coalesce((p ->> 'score')::int, 0), 0), 2520), least(greatest(coalesce((p ->> 'place')::int, 1), 1), 12),
      least(greatest(coalesce((p ->> 'correct')::int, 0), 0), 240), least(greatest(coalesce((p ->> 'asked')::int, 0), 0), 240),
      least(greatest(coalesce((p ->> 'perfect')::int, 0), 0), 12));
    if pid is not null then
      insert into brain_wager_seen (player_id, qid)
      select pid, left(q, 20) from jsonb_array_elements_text(coalesce(g -> 'qids', '[]')) q limit 240
      on conflict (player_id, qid) do update set at = now();
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- stats and standings
-- titles: tournaments won (and live games of 2 or more rounds won).
create or replace function public.brain_wager_summary(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select g.*, gp.score, gp.place, gp.correct, gp.asked, gp.perfect
    from brain_wager_game_players gp join brain_wager_games g on g.id = gp.game_id where gp.player_id = p
  )
  select jsonb_build_object(
    'games', (select count(*) from mine),
    'vsGames', (select count(*) from mine where players > 1),
    'wins', (select count(*) from mine where players > 1 and place = 1),
    'winPct', (select round(100.0 * count(*) filter (where place = 1) / nullif(count(*), 0), 1) from mine where players > 1),
    'bestScore', (select coalesce(max(score), 0) from mine where rounds = 1),
    'correct', (select coalesce(sum(correct), 0) from mine),
    'asked', (select coalesce(sum(asked), 0) from mine),
    'rightPct', (select round(100.0 * sum(correct) / nullif(sum(asked), 0), 1) from mine),
    'perfect', (select coalesce(sum(perfect), 0) from mine),
    'titles', (select count(*) from brain_wager_events e where not e.deleted and p = any (e.champions) and e.rounds >= 2)
            + (select count(*) from mine where kind = 'live' and rounds >= 2 and place = 1),
    'lastPlayed', (select max(ended_at) from mine)
  );
$$;

create or replace function public.brain_wager_stats(p uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from pinochle_players where id = p) or not jg_can_see(p) then null else jsonb_build_object(
    'user', (select jsonb_build_object('id', id, 'name', name) from pinochle_players where id = p),
    'summary', brain_wager_summary(p),
    'recent', coalesce((
      select jsonb_agg(x order by x.ended_at desc) from (
        select g.id, g.kind, g.ended_at, g.players, g.rounds, g.questions, me.place, me.score, me.correct, me.asked,
          (select e.name from brain_wager_events e where e.id = g.event_id) as event,
          (select jsonb_agg(jsonb_build_object('name', case when jg_hidden_from_me(q.player_id) then '🙈 Hidden' else q.name end, 'place', q.place, 'score', q.score) order by q.place, q.seat)
             from brain_wager_game_players q where q.game_id = g.id) as table
        from brain_wager_game_players me join brain_wager_games g on g.id = me.game_id
        where me.player_id = p
        order by g.ended_at desc limit 15
      ) x), '[]'::jsonb)
  ) end;
$$;

-- Every player (for medals and the public 🌟 trophies). Not callable from the site.
create or replace function public.brain_wager_leaderboard_all()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x ->> 'titles')::int desc, (x ->> 'wins')::int desc, (x ->> 'correct')::int desc), '[]'::jsonb)
  from (
    select jsonb_build_object('id', pl.id, 'name', pl.name) || brain_wager_summary(pl.id) as x
    from pinochle_players pl
    where exists (select 1 from brain_wager_game_players gp where gp.player_id = pl.id)
  ) s;
$$;

-- The standings people see: only you and your 👥 friends.
create or replace function public.brain_wager_leaderboard()
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by n), '[]'::jsonb)
  from jsonb_array_elements(brain_wager_leaderboard_all()) with ordinality as t(x, n)
  where jg_can_see((x ->> 'id')::uuid);
$$;

-- ---------------------------------------------------------------- 🔔 notifications (supabase/functions/jg-push, action 'trivia_due')
-- For the notification sender only (service role): closes rounds that are over, then claims the notifications that are due:
-- a round that just opened (everyone in it), and a round closing within 12 hours (people who haven't finished; only for
-- rounds open at least a day and a half). Each is claimed once, so calling it often is safe.
-- → [{ kind: 'open'|'soon', code, name, no, rounds, closesAt, to: [player ids] }]
create or replace function public.brain_wager_due()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  out jsonb := '[]'::jsonb;
  r record;
begin
  perform brain_wager_settle();
  for r in update brain_wager_rounds rd set pushed_at = now()
           from brain_wager_events e
           where e.id = rd.event_id and not e.deleted and rd.pushed_at is null and rd.opens_at <= now() and rd.closes_at > now()
             and rd.opens_at > now() - interval '1 day' and (rd.no > 1 or rd.opens_at > e.created_at + interval '10 minutes')
           returning rd.id, rd.no, rd.closes_at, e.id as eid, e.code, e.name, e.rounds, e.n loop
    out := out || jsonb_build_array(jsonb_build_object('kind', 'open', 'code', r.code, 'name', r.name, 'no', r.no, 'rounds', r.rounds, 'closesAt', r.closes_at,
      'to', (select coalesce(jsonb_agg(player_id), '[]'::jsonb) from brain_wager_players where event_id = r.eid)));
  end loop;
  for r in update brain_wager_rounds rd set reminded_at = now()
           from brain_wager_events e
           where e.id = rd.event_id and not e.deleted and rd.reminded_at is null and rd.closes_at > now() and rd.closes_at <= now() + interval '12 hours'
             and rd.closes_at - rd.opens_at >= interval '36 hours'
           returning rd.id, rd.no, rd.closes_at, e.id as eid, e.code, e.name, e.rounds, e.n loop
    out := out || jsonb_build_array(jsonb_build_object('kind', 'soon', 'code', r.code, 'name', r.name, 'no', r.no, 'rounds', r.rounds, 'closesAt', r.closes_at,
      'to', (select coalesce(jsonb_agg(p.player_id), '[]'::jsonb) from brain_wager_players p where p.event_id = r.eid
             and (select count(*) from brain_wager_answers a where a.round_id = r.id and a.player_id = p.player_id and a.answered_at is not null) < r.n)));
  end loop;
  return out;
end $$;

-- ---------------------------------------------------------------- who may call what
revoke all on function public.brain_wager_norm(text) from public, anon, authenticated;
revoke all on function public.brain_wager_typos(text, text) from public, anon, authenticated;
revoke all on function public.brain_wager_match(text, jsonb) from public, anon, authenticated;
revoke all on function public.brain_wager_new_code() from public, anon, authenticated;
revoke all on function public.brain_wager_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.brain_wager_finish_late(uuid, uuid) from public, anon, authenticated;
revoke all on function public.brain_wager_write_round(uuid) from public, anon, authenticated;
revoke all on function public.brain_wager_scores(uuid) from public, anon, authenticated;
revoke all on function public.brain_wager_crown(uuid) from public, anon, authenticated;
revoke all on function public.brain_wager_settle(uuid) from public, anon, authenticated;
revoke all on function public.brain_wager_summary(uuid) from public, anon, authenticated;
revoke all on function public.brain_wager_leaderboard_all() from public, anon, authenticated;
revoke all on function public.brain_wager_due() from public, anon, authenticated;
grant execute on function public.brain_wager_due() to service_role;
grant execute on function public.brain_wager_settle(uuid) to service_role;
revoke all on function public.brain_wager_create(jsonb) from public, anon;
revoke all on function public.brain_wager_peek(text) from public, anon;
revoke all on function public.brain_wager_join(text) from public, anon;
revoke all on function public.brain_wager_leave(uuid) from public, anon;
revoke all on function public.brain_wager_delete(uuid) from public, anon;
revoke all on function public.brain_wager_event(text) from public, anon;
revoke all on function public.brain_wager_serve(uuid) from public, anon;
revoke all on function public.brain_wager_reveal(uuid, int) from public, anon;
revoke all on function public.brain_wager_answer(uuid, int, text, int) from public, anon;
revoke all on function public.brain_wager_review(uuid) from public, anon;
revoke all on function public.brain_wager_challenge(uuid, int) from public, anon;
revoke all on function public.brain_wager_judge(uuid, uuid, int, boolean) from public, anon;
revoke all on function public.brain_wager_mine() from public, anon;
revoke all on function public.brain_wager_seen_ids(uuid[]) from public, anon;
revoke all on function public.brain_wager_report_game(jsonb) from public, anon;
grant execute on function public.brain_wager_create(jsonb) to authenticated;
grant execute on function public.brain_wager_peek(text) to authenticated;
grant execute on function public.brain_wager_join(text) to authenticated;
grant execute on function public.brain_wager_leave(uuid) to authenticated;
grant execute on function public.brain_wager_delete(uuid) to authenticated;
grant execute on function public.brain_wager_event(text) to authenticated;
grant execute on function public.brain_wager_serve(uuid) to authenticated;
grant execute on function public.brain_wager_reveal(uuid, int) to authenticated;
grant execute on function public.brain_wager_answer(uuid, int, text, int) to authenticated;
grant execute on function public.brain_wager_review(uuid) to authenticated;
grant execute on function public.brain_wager_challenge(uuid, int) to authenticated;
grant execute on function public.brain_wager_judge(uuid, uuid, int, boolean) to authenticated;
grant execute on function public.brain_wager_mine() to authenticated;
grant execute on function public.brain_wager_seen_ids(uuid[]) to authenticated;
grant execute on function public.brain_wager_report_game(jsonb) to authenticated;
revoke all on function public.brain_wager_stats(uuid) from public, anon;   -- signed in only: it shows nothing to anyone else
grant execute on function public.brain_wager_stats(uuid) to authenticated;
grant execute on function public.brain_wager_leaderboard() to anon, authenticated;

-- ---------------------------------------------------------------- 🏅 medals (stats/supabase/medals.sql has the same lines)
do $$
begin
  if to_regclass('public.jg_medal_defs') is null then return; end if;
  insert into public.jg_medal_defs (id, game, fn, field, min, name, ico, need, tier, sort)
  select 'brainwager.' || field || '.' || min, 'brainwager', 'brain_wager_leaderboard', field, min, name, ico, need, tier, sort from (values
    ('wins', 1, 'First Win', '🏆', 'Win a game of Brain Wager', 1, 1),
    ('wins', 5, 'High Five', '🖐️', 'Win 5 games of Brain Wager', 1, 2),
    ('wins', 10, 'Perfect Ten', '🔟', 'Win 10 games of Brain Wager', 2, 3),
    ('wins', 25, 'Champion', '👑', 'Win 25 games of Brain Wager', 3, 4),
    ('wins', 50, 'Grand Champion', '💎', 'Win 50 games of Brain Wager', 4, 5),
    ('games', 10, 'Regular', '🎟️', 'Play 10 games of Brain Wager', 1, 10),
    ('games', 50, 'Super Fan', '📣', 'Play 50 games of Brain Wager', 2, 11),
    ('games', 100, 'Hall of Fame', '🏛️', 'Play 100 games of Brain Wager', 3, 12),
    ('correct', 50, 'Smarty Pants', '🤓', 'Get 50 Brain Wager questions right', 1, 20),
    ('correct', 250, 'Walking Encyclopedia', '📖', 'Get 250 Brain Wager questions right', 2, 21),
    ('correct', 1000, 'Know-It-All', '🧠', 'Get 1,000 Brain Wager questions right', 4, 22),
    ('perfect', 1, 'Perfect Round', '💯', 'Get every question right in a Brain Wager round', 3, 23),
    ('titles', 1, 'Tournament Champ', '🏆', 'Win a Brain Wager tournament', 2, 24),
    ('titles', 5, 'Dynasty', '👑', 'Win 5 Brain Wager tournaments', 4, 25)
  ) as m (field, min, name, ico, need, tier, sort)
  on conflict (id) do update set name = excluded.name, ico = excluded.ico, need = excluded.need, tier = excluded.tier, sort = excluded.sort;
  drop trigger if exists jg_medals on public.brain_wager_game_players;
  create constraint trigger jg_medals after insert or update on public.brain_wager_game_players
    deferrable initially deferred for each row execute function public.jg_medal_trigger('brainwager');
end $$;
