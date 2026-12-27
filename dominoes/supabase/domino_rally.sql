-- Domino Rally: 💾 My builds (and the build being worked on, id '_now') on the player's account.
-- Uses the shared accounts (pinochle_players). The page can only call these functions, and each sees only its caller's rows.
-- data is the build as JSON, squeezed by dominoes/cloud.js. Safe to run again.
create table if not exists public.domino_rally_builds (
  owner uuid not null references public.pinochle_players (id) on delete cascade,
  id text not null,
  name text not null default '',
  t bigint not null,                    -- when it was saved on the device (ms); the newest one wins
  pieces int not null default 0,
  thumb text not null default '',
  data text not null default '',
  gone boolean not null default false,  -- deleted: the row stays, so other devices delete theirs too
  primary key (owner, id)
);
alter table public.domino_rally_builds enable row level security;
revoke all on public.domino_rally_builds from anon, authenticated;

-- What's on the account, without the big parts.
create or replace function public.domino_rally_list() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 't', t, 'count', pieces, 'gone', gone)), '[]'::jsonb)
  from public.domino_rally_builds where owner = auth.uid()
$$;
create or replace function public.domino_rally_get(p_id text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'name', name, 't', t, 'count', pieces, 'thumb', thumb, 'data', data)
  from public.domino_rally_builds where owner = auth.uid() and id = p_id and not gone
$$;
-- Save one build. false = the account already has a newer one (nothing changed). 'full' = no room left on this account.
create or replace function public.domino_rally_save(p_id text, p_name text, p_t bigint, p_count int, p_thumb text, p_data text) returns boolean language plpgsql security definer set search_path = '' as $$
declare n int; size bigint; done int; stamp bigint := least(p_t, (extract(epoch from now()) * 1000)::bigint + 60000);
begin
  if auth.uid() is null or not exists (select 1 from public.pinochle_players where id = auth.uid()) then raise exception 'not signed in'; end if;
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{1,40}$' or stamp is null or p_data is null or length(p_data) < 4 or length(p_data) > 600000
    or length(coalesce(p_thumb, '')) > 80000 or (coalesce(p_thumb, '') <> '' and p_thumb !~ '^data:image/[a-z]+;base64,[A-Za-z0-9+/=]+$') then raise exception 'bad build'; end if;
  perform pg_advisory_xact_lock(hashtextextended('domino_rally' || auth.uid()::text, 0));
  select count(*), coalesce(sum(length(data) + length(thumb)), 0) into n, size from public.domino_rally_builds where owner = auth.uid() and id <> p_id and not gone;
  if n >= 60 or size + length(p_data) + length(coalesce(p_thumb, '')) > 4000000 then raise exception 'full'; end if;
  insert into public.domino_rally_builds as b (owner, id, name, t, pieces, thumb, data)
    values (auth.uid(), p_id, left(coalesce(p_name, ''), 40), stamp, greatest(0, least(coalesce(p_count, 0), 20000)), coalesce(p_thumb, ''), p_data)
    on conflict (owner, id) do update set name = excluded.name, t = excluded.t, pieces = excluded.pieces, thumb = excluded.thumb, data = excluded.data, gone = false where b.t <= excluded.t;
  get diagnostics done = row_count;
  return done > 0;
end $$;
create or replace function public.domino_rally_remove(p_id text, p_t bigint) returns void language sql security definer set search_path = '' as $$
  update public.domino_rally_builds set gone = true, t = greatest(t, least(p_t, (extract(epoch from now()) * 1000)::bigint + 60000)), thumb = '', data = '', name = '', pieces = 0
  where owner = auth.uid() and id = p_id and not gone and t <= p_t
$$;
revoke all on function public.domino_rally_list(), public.domino_rally_get(text), public.domino_rally_save(text, text, bigint, int, text, text), public.domino_rally_remove(text, bigint) from public, anon, authenticated;
grant execute on function public.domino_rally_list(), public.domino_rally_get(text), public.domino_rally_save(text, text, bigint, int, text, text), public.domino_rally_remove(text, bigint) to authenticated;
