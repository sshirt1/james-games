-- 🖍️ Color Corner: pictures kept on the account, share links, and pictures sent to friends. Safe to run again.
-- Needs pinochle/supabase/pinochle.sql (accounts) and stats/supabase/friends.sql (jg_is_friend).
-- A picture is a list of lines and colors (color-corner/engine.js), a few KB, never a photo or a file, and has no words in it.
-- Only its owner, friends it was sent to, and people with its link can open it. A link never says who made the picture.
-- The page can only call the functions below. Up to 40 pictures an account (MAX_PICS in engine.js), 120,000 letters each.
create table if not exists public.color_corner_pictures (
  id uuid primary key,
  owner uuid not null references public.pinochle_players (id) on delete cascade,
  data jsonb not null,
  t bigint not null,               -- when it was last changed on the device that saved it (ms)
  code text unique,                -- its 🔗 link, if it has one
  made_at timestamptz not null default now()
);
create index if not exists color_corner_pictures_owner on public.color_corner_pictures (owner);
create table if not exists public.color_corner_sent (
  picture uuid not null references public.color_corner_pictures (id) on delete cascade,
  from_id uuid not null references public.pinochle_players (id) on delete cascade,
  to_id uuid not null references public.pinochle_players (id) on delete cascade,
  at timestamptz not null default now(),
  seen boolean not null default false,
  heart boolean not null default false,
  gone boolean not null default false,   -- the friend took it off their list
  primary key (picture, to_id)
);
create index if not exists color_corner_sent_to on public.color_corner_sent (to_id, at desc);
create index if not exists color_corner_sent_from on public.color_corner_sent (from_id);
alter table public.color_corner_pictures enable row level security; alter table public.color_corner_sent enable row level security;
revoke all on public.color_corner_pictures, public.color_corner_sent from anon, authenticated;

create or replace function public.color_corner_me() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin if auth.uid() is null or not exists (select 1 from public.pinochle_players where id = auth.uid()) then raise exception 'not signed in'; end if; return auth.uid(); end $$;

-- My gallery, without the pictures themselves: [{ id, t, code, sent, hearts: [names] }]
create or replace function public.color_corner_list() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 't', p.t, 'code', p.code, 'sent', (select count(*) from public.color_corner_sent s where s.picture = p.id),
    'hearts', (select coalesce(jsonb_agg(n.name order by n.name), '[]'::jsonb) from public.color_corner_sent s join public.pinochle_players n on n.id = s.to_id where s.picture = p.id and s.heart and public.jg_is_friend(p.owner, s.to_id))) order by p.t desc), '[]'::jsonb)
  from public.color_corner_pictures p where p.owner = auth.uid()
$$;
create or replace function public.color_corner_get(p_ids uuid[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(id, data), '{}'::jsonb) from public.color_corner_pictures where owner = auth.uid() and id = any ((coalesce(p_ids, '{}'))[1:40])
$$;
-- Gives back false when a newer one is already there.
create or replace function public.color_corner_save(p_id uuid, p_data jsonb, p_t bigint) returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := public.color_corner_me(); n bigint := least(coalesce(p_t, 0), (extract(epoch from now()) * 1000)::bigint + 60000); was public.color_corner_pictures;
begin
  if p_id is null or jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_data -> 'o') is distinct from 'array' or coalesce(p_data ->> 'p', '') !~ '^[a-z0-9]{1,24}$'
    or length(p_data::text) > 140000 or (select count(*) from jsonb_object_keys(p_data)) <> 2 then raise exception 'bad picture'; end if;
  perform 1 from public.pinochle_players where id = me for update;   -- one save at a time, so the count below is right
  select * into was from public.color_corner_pictures where id = p_id;
  if found then
    if was.owner <> me then raise exception 'bad picture'; end if; if was.t > n then return false; end if;
    update public.color_corner_pictures set data = p_data, t = n where id = p_id; return true;
  end if;
  if (select count(*) from public.color_corner_pictures where owner = me) >= 40 then raise exception 'gallery full'; end if;
  insert into public.color_corner_pictures (id, owner, data, t) values (p_id, me, p_data, n); return true;
end $$;
create or replace function public.color_corner_delete(p_id uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.color_corner_pictures where id = p_id and owner = auth.uid()
$$;
-- 🔗 on: gives back the link's code (the same one every time while it's on). off: the link stops working for good.
create or replace function public.color_corner_link(p_id uuid, p_on boolean) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := public.color_corner_me(); c text;
begin
  update public.color_corner_pictures set code = case when p_on then coalesce(code, substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) end where id = p_id and owner = me returning code into c;
  if not found then raise exception 'no picture'; end if; return c;
end $$;
create or replace function public.color_corner_open(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select data from public.color_corner_pictures where code = p_code
$$;

-- ---------------------------------------------------------------- 👥 friends
-- Gives back how many friends got it. Sending it again puts it back on top of their list; 60 a day at most.
create or replace function public.color_corner_send(p_id uuid, p_to uuid[]) returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := public.color_corner_me(); n int;
begin
  if not exists (select 1 from public.color_corner_pictures where id = p_id and owner = me) then raise exception 'no picture'; end if;
  if (select count(*) from public.color_corner_sent where from_id = me and at > now() - interval '1 day') + coalesce(cardinality(p_to), 0) > 60 then raise exception 'too many today'; end if;
  insert into public.color_corner_sent as s (picture, from_id, to_id) select distinct p_id, me, x from unnest(p_to) x where public.jg_is_friend(me, x)
    on conflict (picture, to_id) do update set at = now(), seen = false, gone = false where s.gone or s.seen;
  get diagnostics n = row_count; return n;
end $$;
-- Pictures friends sent me: [{ id, from, name, at, seen, heart }]
create or replace function public.color_corner_inbox() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (select jsonb_build_object('id', s.picture, 'from', s.from_id, 'name', n.name, 'at', s.at, 'seen', s.seen, 'heart', s.heart) x
    from public.color_corner_sent s join public.pinochle_players n on n.id = s.from_id where s.to_id = auth.uid() and not s.gone and public.jg_is_friend(s.from_id, s.to_id) order by s.at desc limit 60) q
$$;
-- For the home page: how many new ones, and who sent the last one
create or replace function public.color_corner_new() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('n', count(*), 'name', (array_agg(n.name order by s.at desc))[1], 'at', max(s.at))
    from public.color_corner_sent s join public.pinochle_players n on n.id = s.from_id where s.to_id = auth.uid() and not s.gone and not s.seen and public.jg_is_friend(s.from_id, s.to_id)
$$;
create or replace function public.color_corner_view(p_ids uuid[]) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(p.id, p.data), '{}'::jsonb) from public.color_corner_sent s join public.color_corner_pictures p on p.id = s.picture
    where s.to_id = auth.uid() and not s.gone and public.jg_is_friend(s.from_id, s.to_id) and s.picture = any ((coalesce(p_ids, '{}'))[1:20])
$$;
-- what: 'seen', 'heart', 'unheart' or 'gone'
create or replace function public.color_corner_mark(p_id uuid, p_what text) returns void language sql security definer set search_path = '' as $$
  update public.color_corner_sent set seen = true, gone = gone or p_what = 'gone', heart = case p_what when 'heart' then true when 'unheart' then false else heart end
    where picture = p_id and to_id = auth.uid() and p_what in ('seen', 'heart', 'unheart', 'gone')
$$;
revoke all on function public.color_corner_me(), public.color_corner_list(), public.color_corner_get(uuid[]), public.color_corner_save(uuid, jsonb, bigint), public.color_corner_delete(uuid), public.color_corner_link(uuid, boolean), public.color_corner_open(text),
  public.color_corner_send(uuid, uuid[]), public.color_corner_inbox(), public.color_corner_new(), public.color_corner_view(uuid[]), public.color_corner_mark(uuid, text) from public, anon, authenticated;
grant execute on function public.color_corner_open(text) to anon, authenticated;
grant execute on function public.color_corner_list(), public.color_corner_get(uuid[]), public.color_corner_save(uuid, jsonb, bigint), public.color_corner_delete(uuid), public.color_corner_link(uuid, boolean),
  public.color_corner_send(uuid, uuid[]), public.color_corner_inbox(), public.color_corner_new(), public.color_corner_view(uuid[]), public.color_corner_mark(uuid, text) to authenticated;
