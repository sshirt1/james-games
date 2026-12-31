-- 💡 Brain Wager 👥 group challenges: invites that last.
-- A take-your-time quiz or tournament is a challenge for many people at once. Anyone can join with its one link
-- (?t=CODE, signed in or as a 👤 guest), and anyone already in it can invite friends or a whole 🏘️ group
-- (stats/supabase/groups.sql). An invite here stays until the quiz or tournament ends: it shows in the invited person's
-- 💡 Quiz time box on the home page and on Brain Wager's start screen until they join or say no thanks. Each invite
-- also makes a jg_invites row (the usual 📨 "You're invited" row and its 🔔, sent by jg-push's 'invite' action).
--
-- Needs brain_wager.sql, friends.sql (jg_invites, jg_is_friend), groups.sql (jg_in_group, jg_group_members) and
-- guests.sql (jg_guest_tidy). Safe to run again. It replaces brain_wager_mine, brain_wager_join, brain_wager_peek
-- and jg_guest_tidy with the versions below (the same as before, plus invites and guests in a running quiz).

create table if not exists public.brain_wager_invites (
  event_id uuid not null references public.brain_wager_events (id) on delete cascade,
  player_id uuid not null references public.pinochle_players (id) on delete cascade,
  from_id uuid not null references public.pinochle_players (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (event_id, player_id)
);
create index if not exists brain_wager_invites_p on public.brain_wager_invites (player_id);
alter table public.brain_wager_invites enable row level security;

-- Invite friends (p_ids) or everyone in one of my groups (p_group) to a quiz or tournament I'm in.
-- → { ids: [jg_invites ids, for jg-push 'invite'], invited, already (in it), skipped }
create or replace function public.brain_wager_invite(p_code text, p_group uuid default null, p_ids uuid[] default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  e record;
  them uuid[];
  who uuid; ids uuid[] := '{}'; new_id uuid; invited int := 0; already int := 0; skipped int := 0;
  label text;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into e from brain_wager_events where code = upper(btrim(p_code)) and not deleted;
  if e.id is null then raise exception 'No quiz has that code.'; end if;
  if not brain_wager_member(e.id, me) then raise exception 'Join it first, then you can invite people.'; end if;
  if e.settled_at is not null or e.ends_at <= now() then raise exception 'That one is over.'; end if;
  if p_group is not null then
    if not jg_in_group(p_group, me) then raise exception 'You aren’t in that group.'; end if;
    select coalesce(array_agg(player_id), '{}') into them from jg_group_members where group_id = p_group and status = 'member' and player_id <> me;
    if coalesce(array_length(them, 1), 0) = 0 then raise exception 'Nobody else is in that group yet.'; end if;
  else
    select coalesce(array_agg(distinct x), '{}') into them from unnest(coalesce(p_ids, '{}')) x where x <> me and jg_is_friend(me, x);
    if coalesce(array_length(them, 1), 0) = 0 then raise exception 'Pick someone to invite.'; end if;
  end if;
  if array_length(them, 1) > 50 then raise exception 'That’s too many to invite all at once.'; end if;
  if (select count(*) from jg_invites where from_id = me and created_at > now() - interval '1 hour') + array_length(them, 1) > 120 then
    raise exception 'That’s a lot of invites. Try again in a little while.';
  end if;
  label := left('💡 the Brain Wager ' || case when e.kind = 'tournament' then 'tournament' else 'quiz' end || ' “' || e.name || '”', 60);
  foreach who in array them loop
    if brain_wager_member(e.id, who) then already := already + 1; continue; end if;
    if exists (select 1 from brain_wager_invites where event_id = e.id and player_id = who and at > now() - interval '10 minutes') then
      skipped := skipped + 1; continue;
    end if;
    insert into brain_wager_invites (event_id, player_id, from_id) values (e.id, who, me)
      on conflict (event_id, player_id) do update set from_id = excluded.from_id, at = now();
    insert into jg_invites (from_id, to_id, game, label, code) values (me, who, 'brain-wager', label, e.code) returning id into new_id;
    ids := ids || new_id;
    invited := invited + 1;
  end loop;
  return jsonb_build_object('ids', to_jsonb(ids), 'invited', invited, 'already', already, 'skipped', skipped);
end $$;

-- "No thanks": take an invite off my lists.
create or replace function public.brain_wager_invite_dismiss(p_code text)
returns void
language sql security definer set search_path = public as $$
  delete from brain_wager_invites i using brain_wager_events e
  where e.id = i.event_id and e.code = upper(btrim(p_code)) and i.player_id = auth.uid();
$$;

-- What a link shows before joining (as before, plus who invited me, if anyone did).
create or replace function public.brain_wager_peek(p_code text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', e.id, 'code', e.code, 'name', e.name, 'kind', e.kind, 'level', e.level, 'n', e.n, 'secs', e.secs,
    'rounds', e.rounds, 'everyHours', e.every_hours, 'openHours', e.open_hours, 'endsAt', e.ends_at, 'settled', e.settled_at is not null,
    'host', (select name from pinochle_players where id = e.host),
    'players', (select count(*) from brain_wager_players where event_id = e.id),
    'joined', brain_wager_member(e.id, auth.uid()),
    'invitedBy', (select pl.name from brain_wager_invites i join pinochle_players pl on pl.id = i.from_id where i.event_id = e.id and i.player_id = auth.uid()))
  from brain_wager_events e where e.code = upper(btrim(p_code)) and not e.deleted;
$$;

-- Joining (as before), which also uses up my invite.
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
  delete from brain_wager_invites where event_id = e.id and player_id = me;
  return e.id;
end $$;

-- My quizzes and tournaments that aren't long over (as before), then the ones I'm invited to and haven't joined:
-- those have invited: true and from (who invited me), and only while they're still running.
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
    where not e.deleted and e.ends_at > now() - interval '7 days'
    union all
    select jsonb_build_object('code', e.code, 'name', e.name, 'kind', e.kind, 'isHost', false, 'rounds', e.rounds, 'n', e.n,
      'settled', false, 'invited', true, 'from', (select name from pinochle_players where id = i.from_id), 'endsAt', e.ends_at,
      'host', (select name from pinochle_players where id = e.host),
      'round', (select jsonb_build_object('id', r.id, 'no', r.no, 'status', brain_wager_status(r), 'opensAt', r.opens_at, 'closesAt', r.closes_at, 'answered', 0)
        from brain_wager_rounds r where r.event_id = e.id and r.closes_at > now() order by r.no limit 1),
      'checks', 0,
      'sort', '0' || to_char(i.at, 'YYYYMMDDHH24MISS')) as x   -- invites first
    from brain_wager_invites i join brain_wager_events e on e.id = i.event_id
    where i.player_id = me and not e.deleted and e.settled_at is null and e.ends_at > now()
      and not exists (select 1 from brain_wager_players p where p.event_id = e.id and p.player_id = me)) s);
end $$;

-- 👤 Guests who never played are tidied away after 7 days (as before), but not while they're in a quiz or tournament
-- that is still running: someone who joined a tournament by its link may only play round 1 next week.
create or replace function public.jg_guest_tidy()
returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from jg_async_offers where taken_by is null and expires_at <= now();
  delete from jg_async_offers where taken_by is not null and created_at < now() - interval '30 days';
  with gone as (
    delete from auth.users u where u.is_anonymous and u.created_at < now() - interval '7 days'
      and not exists (select 1 from jg_async_games g where u.id = any (g.players))
      and not exists (select 1 from jg_async_offers o where o.from_id = u.id or o.taken_by = u.id)
      and not exists (select 1 from jg_player_days d where d.player_id = u.id)
      and not exists (select 1 from brain_wager_players bp join brain_wager_events be on be.id = bp.event_id
                      where bp.player_id = u.id and not be.deleted and be.ends_at > now())
    returning 1)
  select count(*) into n from gone;
  return n;
end $$;

revoke all on function public.brain_wager_invite(text, uuid, uuid[]) from public, anon;
revoke all on function public.brain_wager_invite_dismiss(text) from public, anon;
revoke all on function public.brain_wager_peek(text) from public;
revoke all on function public.brain_wager_join(text) from public, anon;
revoke all on function public.brain_wager_mine() from public, anon;
grant execute on function public.brain_wager_invite(text, uuid, uuid[]) to authenticated;
grant execute on function public.brain_wager_invite_dismiss(text) to authenticated;
grant execute on function public.brain_wager_peek(text) to anon, authenticated;   -- a link opened before signing in shows what it is
grant execute on function public.brain_wager_join(text) to authenticated;
grant execute on function public.brain_wager_mine() to authenticated;
