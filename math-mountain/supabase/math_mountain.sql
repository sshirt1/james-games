-- 🏔️ Math Mountain (math-mountain/): the database checks every answer again and pays math Bricks.
-- Progress lives in the game's small save (jg_small_saves, game 'math_mountain'); this file keeps only what Bricks need.
--   math_mountain_check(topic, op, a, b, answer)  is it a real problem of that topic, and is the answer right? (null: not a real one)
--                                                 It must agree with answer() and the makers in engine.js: test/database.test.mjs checks thousands.
--   math_mountain_report(topic, items, mastered, warm)   after a round of practice or the ☀️ warm-up
--   math_mountain_place(grade)                    after 🧭 Find my spot (only ever goes up)
-- Bricks (James, Dec 31 2026): their own 50 a day ('math_cap'), on top of the site's 100. 1 for each right answer on the first try,
-- only while the topic is still being learned: each topic pays at most 10 + 5 × its grade in all, and nothing for a topic more
-- than one grade below the highest grade the player placed into or mastered. So easy topics can't be farmed. ☀️ The warm-up pays
-- 5 more once a day with 4 of 5 right. Raise these numbers in jg_brick_rules, never cut them.
-- Needs pinochle.sql and stats/supabase/bricks.sql. Safe to run again.
insert into public.jg_brick_rules (key, n, note) values
  ('math_cap', 50, 'Math Mountain: the most in a day, on top of the rest'), ('math_right', 1, 'Math Mountain: a right answer on the first try'),
  ('math_warm', 5, 'Math Mountain: the daily warm-up with 4 of 5 right')
on conflict (key) do nothing;

create table if not exists public.math_mountain_players (
  player_id uuid primary key references public.pinochle_players (id) on delete cascade,
  placed int not null default -1,     -- 🧭 the grade Find my spot put them in
  day date, day_n int not null default 0,   -- math Bricks today
  warm date,                          -- the last day the warm-up paid
  last_at timestamptz,                -- the last report: a round can't come back quicker than 2 seconds a problem
  created_at timestamptz not null default now()
);
create table if not exists public.math_mountain_topics (
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  topic text not null,
  tried int not null default 0, right_n int not null default 0,
  paid int not null default 0,        -- Bricks this topic has paid
  mastered_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (player_id, topic)
);
alter table public.math_mountain_players enable row level security; alter table public.math_mountain_topics enable row level security;
revoke all on public.math_mountain_players, public.math_mountain_topics from anon, authenticated;
grant all on public.math_mountain_players, public.math_mountain_topics to service_role;

-- a topic's grade (0 is kindergarten), or null if there's no such topic. Keep it in step with TOPICS in engine.js.
create or replace function public.math_mountain_grade(t text) returns int language sql immutable set search_path = '' as $$
  select case t when 'count' then 0 when 'add10' then 0 when 'sub10' then 0 when 'add20' then 1 when 'sub20' then 1 when 'tens' then 1
    when 'add100' then 2 when 'sub100' then 2 when 'groups' then 3 when 'times' then 3 when 'share' then 3 when 'divide' then 3
    when 'mulbig' then 4 when 'longdiv' then 4 when 'tenths' then 4 when 'decadd' then 5 when 'dec10' then 5 when 'decmul' then 5 when 'decdiv' then 5
    when 'divdec' then 6 when 'decmix' then 6 when 'negadd' then 7 when 'negmul' then 7 when 'powers' then 8 end
$$;

create or replace function public.math_mountain_check(t text, op text, a text, b text, given text) returns boolean language plpgsql immutable set search_path = '' as $$
declare x numeric; y numeric; sx int; sy int; e numeric; g numeric; q numeric; ok boolean; m text[];
  wi boolean;   -- both whole numbers
begin
  if a !~ '^-?\d{1,6}(\.\d{1,3})?$' or b !~ '^-?\d{1,6}(\.\d{1,3})?$' or given is null or length(given) > 20 then return null; end if;
  x := a::numeric; y := b::numeric; sx := length(split_part(a, '.', 2)); sy := length(split_part(b, '.', 2)); wi := sx = 0 and sy = 0;
  ok := case t
    when 'count' then op = 'n' and wi and x between 1 and 20
    when 'add10' then op = 'add' and wi and x >= 0 and y >= 1 and x + y <= 10
    when 'sub10' then op = 'sub' and wi and x between 2 and 10 and y between 1 and x
    when 'add20' then op = 'add' and wi and x >= 1 and y >= 1 and x + y <= 20
    when 'sub20' then op = 'sub' and wi and x between 5 and 20 and y between 1 and x
    when 'tens' then op = 'pv' and wi and x between 1 and 9 and y between 0 and 9
    when 'add100' then op = 'add' and wi and x >= 11 and y >= 10 and x + y <= 999
    when 'sub100' then op = 'sub' and wi and x between 30 and 999 and y >= 10 and y < x
    when 'groups' then op = 'mul' and wi and x between 2 and 6 and y between 2 and 6
    when 'times' then op = 'mul' and wi and x between 1 and 12 and y between 1 and 12
    when 'share' then op = 'div' and wi and y between 2 and 5 and mod(x, y) = 0 and x / y between 1 and 6
    when 'divide' then op = 'div' and wi and y between 2 and 12 and mod(x, y) = 0 and x / y between 1 and 12
    when 'mulbig' then op = 'mul' and wi and x between 12 and 499 and y between 2 and 39
    when 'longdiv' then op in ('div', 'divr') and wi and y between 2 and 9 and x between 22 and 1449 and (op = 'divr' or mod(x, y) = 0)
    when 'tenths' then op = 'pvd' and wi and x between 0 and 9 and y between 0 and 9 and x + y > 0
    when 'dec10' then op in ('mul', 'div') and y in (10, 100, 1000) and sy = 0 and x > 0 and x < 1000 and sx <= 2
    when 'negadd' then op in ('add', 'sub') and wi and x between -25 and 25 and y between -25 and 25 and x <> 0 and y <> 0 and (x < 0 or y < 0 or (op = 'sub' and x < y))
    when 'negmul' then op in ('mul', 'div') and wi and (x < 0 or y < 0) and y between -12 and 12 and y <> 0 and x <> 0 and (case when op = 'mul' then x between -12 and 12 else mod(x, y) = 0 and abs(x / y) <= 12 end)
    when 'powers' then wi and ((op = 'pow' and ((y = 2 and x between 2 and 12) or (y = 3 and x between 2 and 6)))
      or (op = 'root' and ((y = 2 and exists (select 1 from generate_series(2, 15) s where s * s = x)) or (y = 3 and exists (select 1 from generate_series(2, 6) s where s * s * s = x)))))
    else null end;
  -- the decimal topics (decmix is any of them)
  if t in ('decadd', 'decmul', 'decdiv', 'divdec', 'decmix') then
    ok := (t in ('decadd', 'decmix') and op in ('add', 'sub') and x > 0 and y > 0 and x < 1000 and y < 1000 and sx <= 2 and sy <= 2 and (sx > 0 or sy > 0) and (op = 'add' or x >= y))
      or (t in ('decmul', 'decmix') and op = 'mul' and x > 0 and y > 0 and x < 500 and y < 500 and sx + sy between 1 and 3)
      or (t in ('decdiv', 'decmix') and op = 'div' and sy = 0 and y between 2 and 9 and x > 0 and x < 100 and sx <= 2 and (sx > 0 or mod(x, y) <> 0) and mod(x * 1000, y) = 0)
      or (t in ('divdec', 'decmix') and op = 'div' and sy between 1 and 2 and y > 0 and y < 1 and x > 0 and x < 100 and sx <= 2 and mod(x, y) = 0 and x / y <= 100);
  end if;
  if ok is not true then return null; end if;
  if op = 'divr' then
    m := regexp_match(given, '^(\d{1,6})R(\d{1,6})$'); if m is null then return false; end if;
    return m[1]::numeric = trunc(x / y) and m[2]::numeric = mod(x, y);
  end if;
  if given !~ '^-?\d{1,9}(\.\d{1,6})?$' then return false; end if; g := given::numeric;
  e := case op when 'n' then x when 'add' then x + y when 'sub' then x - y when 'mul' then x * y when 'div' then x / y
    when 'pv' then 10 * x + y when 'pvd' then x / 10 + y / 100 when 'pow' then power(x, y) when 'root' then round(power(x, 1 / y)) end;
  if op = 'div' then return g * y = x; end if;   -- exact: no rounding from x / y
  return g = e;
end $$;

-- 🧭 Find my spot: the grade it put them in (only ever goes up, so it can't be used to unlock easy Bricks again)
create or replace function public.math_mountain_place(p_grade int) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.pinochle_players where id = auth.uid()) then return; end if;
  insert into public.math_mountain_players (player_id, placed) values (auth.uid(), greatest(-1, least(8, p_grade)))
  on conflict (player_id) do update set placed = greatest(public.math_mountain_players.placed, least(8, p_grade));
end $$;

-- A finished round. p_items: up to 12 of [topic, op, a, b, the first answer typed]. p_mastered: topics the page says are now
-- mastered (that only raises the frontier, so saying so pays less, never more). p_warm: it was the ☀️ warm-up.
-- → { right, counted }. It never says how many Bricks: bricks.js shows that.
create or replace function public.math_mountain_report(p_topic text, p_items jsonb, p_mastered text[] default '{}', p_warm boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); w public.math_mountain_players; it jsonb; t text; ok boolean; n int := 0; good int := 0; fast boolean;
  today date := public.jg_brick_today(); used int; cap int := public.jg_brick_rule('math_cap'); front int; want jsonb := '{}'::jsonb; k text; a int; done int; got int;
begin
  if me is null or not exists (select 1 from public.pinochle_players where id = me) then return null; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 12 then raise exception 'bad round'; end if;
  insert into public.math_mountain_players (player_id) values (me) on conflict do nothing;
  select * into w from public.math_mountain_players where player_id = me for update;
  fast := w.last_at is not null and now() - w.last_at < jsonb_array_length(p_items) * interval '2 seconds';
  used := case when w.day = today then w.day_n else 0 end;
  for it in select value from jsonb_array_elements(p_items) loop
    t := it ->> 0; if public.math_mountain_grade(t) is null or (not p_warm and t <> p_topic) then continue; end if;
    ok := public.math_mountain_check(t, it ->> 1, it ->> 2, it ->> 3, it ->> 4); if ok is null then continue; end if;
    n := n + 1; if ok then good := good + 1; end if;
    insert into public.math_mountain_topics (player_id, topic, tried, right_n) values (me, t, 1, case when ok then 1 else 0 end)
    on conflict (player_id, topic) do update set tried = public.math_mountain_topics.tried + 1, right_n = public.math_mountain_topics.right_n + excluded.right_n, updated_at = now();
    if ok and not fast then want := jsonb_set(want, array[t], to_jsonb(coalesce((want ->> t)::int, 0) + public.jg_brick_rule('math_right'))); end if;
  end loop;
  -- topics they say are mastered (and have really answered at least 10 of right)
  update public.math_mountain_topics set mastered_at = now() where player_id = me and topic = any (coalesce(p_mastered, '{}')) and mastered_at is null and right_n >= 10;
  select greatest(w.placed, coalesce(max(public.math_mountain_grade(topic)), 0), 0) into front from public.math_mountain_topics where player_id = me and mastered_at is not null;
  -- pay, topic by topic: only topics still being learned, near or above the frontier, and within the day's math limit
  for k in select key from jsonb_each(want) loop
    select paid into done from public.math_mountain_topics where player_id = me and topic = k;
    if public.math_mountain_grade(k) < front - 1 then continue; end if;
    a := least((want ->> k)::int, 10 + 5 * public.math_mountain_grade(k) - done, cap - used); if a <= 0 then continue; end if;
    got := public.jg_give_bricks(me, 'math', a, 'mm:' || k || ':' || done, false);
    update public.math_mountain_topics set paid = paid + got where player_id = me and topic = k; used := used + got;
  end loop;
  if p_warm and good >= 4 and w.warm is distinct from today and not fast and used < cap then
    got := public.jg_give_bricks(me, 'math', least(public.jg_brick_rule('math_warm'), cap - used), 'mmw:' || today, false); used := used + got;
    update public.math_mountain_players set warm = today where player_id = me;
  end if;
  update public.math_mountain_players set last_at = now(), day = today, day_n = used where player_id = me;
  if n > 0 then perform public.jg_brick_play(me); end if;   -- counts as playing today, for 🎁 gifts
  return jsonb_build_object('right', good, 'counted', n);
end $$;
revoke all on function public.math_mountain_grade(text), public.math_mountain_check(text, text, text, text, text), public.math_mountain_place(int), public.math_mountain_report(text, jsonb, text[], boolean) from public, anon, authenticated;
grant execute on function public.math_mountain_place(int), public.math_mountain_report(text, jsonb, text[], boolean) to authenticated;
