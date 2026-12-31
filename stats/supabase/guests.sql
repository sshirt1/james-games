-- James Games: 🔗 challenge links and 👤 guest players (pinochle/js/challengelink.js, pinochle/js/guest.js, challenge/).
--
-- A link challenge: instead of picking a friend, the challenger makes a link (an "offer": the game, its choices and its
-- time limit, kept below). Whoever opens it first takes it: the game is made then, with them in seat 0 and their move
-- first, so they can play straight away. Someone without an account picks a name and plays as a guest: Supabase's
-- anonymous sign-in gives them a real account id, kept in that one browser. If they make an account later (a name and
-- a PIN, like everyone), it's the same account id, so their games, records and stats stay theirs.
-- Guests are marked guest and hidden (🙈 Hide me: off the public 🌟 trophies and away from strangers) until they make
-- their account. A link nobody takes goes away when its time limit runs out, and guests who never played a game are
-- deleted after 7 days (jg_guest_tidy(), run by time_limits_cron.sql).
--
-- Needs: Authentication → Sign In / Providers → "Allow anonymous sign-ins" switched on, and "Confirm email" off (it is).
-- Order: after time_limits.sql. Safe to run again.

alter table public.pinochle_players add column if not exists guest boolean not null default false;

-- ---------------------------------------------------------------- guests
-- A new guest names themselves. Only for an anonymous sign-in, once (again just renames them).
create or replace function public.jg_guest_start(p_name text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  n text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if me is null or not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'Not a guest.'; end if;
  if char_length(n) < 2 or char_length(n) > 20 then raise exception 'Name must be 2–20 characters.'; end if;
  if exists (select 1 from pinochle_players where lower(name) = lower(n) and id <> me)
     or exists (select 1 from auth.users where email = jg_name_email(n) and id <> me) then
    raise exception 'That name is taken. Try another, like % 2.', n;
  end if;
  begin
    insert into pinochle_players (id, name, guest, hidden) values (me, n, true, true)
      on conflict (id) do update set name = excluded.name;
  exception when unique_violation then raise exception 'That name is taken. Try another, like % 2.', n;
  end;
  return (select jsonb_build_object('id', id, 'name', name, 'avatar', avatar, 'guest', guest) from pinochle_players where id = me);
end $$;

-- Before a guest makes their account: is this name free for them? (Raises if not.)
create or replace function public.jg_guest_check(p_name text)
returns boolean
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); n text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if me is null then raise exception 'Not signed in.'; end if;
  if char_length(n) < 2 or char_length(n) > 20 then raise exception 'Name must be 2–20 characters.'; end if;
  if exists (select 1 from pinochle_players where lower(name) = lower(n) and id <> me)
     or exists (select 1 from auth.users where email = jg_name_email(n) and id <> me) then
    raise exception 'That name is taken. Pick another one.';
  end if;
  return true;
end $$;

-- After the guest's device linked a sign-in (supabase.auth.updateUser: the name's pretend email, then the PIN):
-- they're a full account now. A new name goes everywhere their old one was (jg_change_name).
create or replace function public.jg_guest_keep(p_name text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'); was text; mail text;
begin
  if me is null then raise exception 'Not signed in.'; end if;
  select email into mail from auth.users where id = me and not coalesce(is_anonymous, false);
  if mail is null or mail not like '%@players.clabyosh-pinochle.app' then raise exception 'Make the account first.'; end if;
  select name into was from pinochle_players where id = me;
  if was is null then raise exception 'Not signed in.'; end if;
  if was is distinct from n and char_length(n) between 2 and 20 then perform jg_change_name(n, jg_name_email(n)); end if;
  update pinochle_players set guest = false, hidden = false where id = me and guest;
  return (select jsonb_build_object('id', id, 'name', name, 'avatar', avatar, 'guest', guest) from pinochle_players where id = me);
end $$;

-- ---------------------------------------------------------------- 🔗 challenge links
create table if not exists public.jg_async_offers (
  token text primary key check (token ~ '^[0-9a-f]{16}$'),
  game text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  label text not null default '',
  from_id uuid not null references public.pinochle_players (id) on delete cascade,   -- the challenger (seat 1 once taken)
  state jsonb not null,                                                         -- the game's starting state, seat 0 = whoever takes it
  summary text,
  limit_hours int not null default 72 check (limit_hours in (24, 72, 168)),
  taken_by uuid references public.pinochle_players (id) on delete cascade,
  game_id uuid references public.jg_async_games (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists jg_async_offers_from on public.jg_async_offers (from_id);
alter table public.jg_async_offers enable row level security;   -- no policies: only the functions below
revoke all on public.jg_async_offers from public, anon, authenticated;

-- Make a link. Gives back its token (the link is challenge/?c=<token>).
create or replace function public.jg_async_offer(p_game text, p_label text, p_state jsonb, p_summary text default null, p_limit int default 72)
returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t text := left(replace(gen_random_uuid()::text, '-', ''), 16); h int := case when p_limit in (24, 72, 168) then p_limit else 72 end;
begin
  if me is null or not exists (select 1 from pinochle_players where id = me) then raise exception 'Not signed in.'; end if;
  if p_game not in ('bonus-round', 'cryptograms', 'calc-quest', 'daily-five', 'word-shake', 'treat-tray', 'draw-guess', 'dogdoku', 'secret-agents', 'mind-meter', 'two-truths', 'comet-keys', 'mind-match', 'letter-lists') then raise exception 'That game can’t be sent as a link.'; end if;
  if p_state is null or pg_column_size(p_state) > 300000 then raise exception 'The game is too big to save.'; end if;
  if (select count(*) from jg_async_offers where from_id = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'That’s a lot of links today! Try again tomorrow.';
  end if;
  insert into jg_async_offers (token, game, label, from_id, state, summary, limit_hours, expires_at)
  values (t, p_game, left(coalesce(p_label, ''), 40), me, p_state, left(p_summary, 200), h, now() + make_interval(hours => h));
  return t;
end $$;

-- My links nobody has taken yet, for the 📬 box: [{ token, game, label, createdAt, expiresAt }]
create or replace function public.jg_async_offers_mine(p_game text default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('token', token, 'game', game, 'label', label, 'createdAt', created_at, 'expiresAt', expires_at) order by created_at desc), '[]'::jsonb)
  from jg_async_offers where from_id = auth.uid() and taken_by is null and expires_at > now() and (p_game is null or game = p_game);
$$;

create or replace function public.jg_async_offer_cancel(p_token text)
returns void
language sql security definer set search_path = public as $$
  delete from jg_async_offers where token = p_token and from_id = auth.uid() and taken_by is null;
$$;

-- What a link is, before signing in (anyone with the link may ask): { game, label, from, open, mine, gameId }
-- open: it can still be taken. mine: you made it. gameId: you already took it.
create or replace function public.jg_async_offer_peek(p_token text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('game', o.game, 'label', o.label, 'from', p.name, 'limitHours', o.limit_hours,
    'open', o.taken_by is null and o.expires_at > now(), 'mine', o.from_id = auth.uid(),
    'gameId', case when o.taken_by = auth.uid() then o.game_id end)
  from jg_async_offers o join pinochle_players p on p.id = o.from_id where o.token = p_token;
$$;

-- Take a link: makes the game (you in seat 0, your move first) and gives back { id, game }.
create or replace function public.jg_async_offer_take(p_token text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o jg_async_offers; g jg_async_games;
begin
  if me is null or not exists (select 1 from pinochle_players where id = me) then raise exception 'Not signed in.'; end if;
  select * into o from jg_async_offers where token = p_token for update;
  if not found then raise exception 'That challenge link isn’t here any more.'; end if;
  if o.taken_by = me and o.game_id is not null then return jsonb_build_object('id', o.game_id, 'game', o.game); end if;
  if o.from_id = me then raise exception 'That’s your own challenge link. Send it to a friend!'; end if;
  if o.taken_by is not null then raise exception 'Someone already took this challenge.'; end if;
  if o.expires_at <= now() then raise exception 'This challenge ran out of time. Ask for a new link!'; end if;
  if (select count(*) from jg_async_offers where taken_by = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'That’s a lot of challenges today! Try again tomorrow.';
  end if;
  insert into jg_async_games (game, label, players, turn, state, summary, created_by, last_mover, limit_hours)
  values (o.game, o.label, array[me, o.from_id], me, o.state, o.summary, o.from_id, o.from_id, o.limit_hours)
  returning * into g;
  update jg_async_offers set taken_by = me, game_id = g.id where token = p_token;
  return jsonb_build_object('id', g.id, 'game', g.game);
end $$;

-- ---------------------------------------------------------------- 🧹 tidying up (time_limits_cron.sql, hourly)
create or replace function public.jg_guest_tidy()
returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from jg_async_offers where taken_by is null and expires_at <= now();
  delete from jg_async_offers where taken_by is not null and created_at < now() - interval '30 days';
  -- guests who never played a game: nothing of theirs is anywhere
  with gone as (
    delete from auth.users u where u.is_anonymous and u.created_at < now() - interval '7 days'
      and not exists (select 1 from jg_async_games g where u.id = any (g.players))
      and not exists (select 1 from jg_async_offers o where o.from_id = u.id or o.taken_by = u.id)
      and not exists (select 1 from jg_player_days d where d.player_id = u.id)
    returning 1)
  select count(*) into n from gone;
  return n;
end $$;

-- ---------------------------------------------------------------- who may call what
revoke all on function public.jg_guest_start(text), public.jg_guest_check(text), public.jg_guest_keep(text),
  public.jg_async_offer(text, text, jsonb, text, int), public.jg_async_offers_mine(text), public.jg_async_offer_cancel(text),
  public.jg_async_offer_peek(text), public.jg_async_offer_take(text), public.jg_guest_tidy() from public, anon, authenticated;
grant execute on function public.jg_guest_start(text), public.jg_guest_check(text), public.jg_guest_keep(text),
  public.jg_async_offer(text, text, jsonb, text, int), public.jg_async_offers_mine(text), public.jg_async_offer_cancel(text),
  public.jg_async_offer_take(text) to authenticated;
grant execute on function public.jg_async_offer_peek(text) to anon, authenticated;
