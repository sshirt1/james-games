-- Dream House: one saved house per account, and look-only share links.
-- Uses the shared accounts (pinochle_players). The page can only call these functions. Safe to run again.
-- A house is only numbers and names of furniture (dream-house/data.js): no typed words, and no player names on shared houses.
create table if not exists public.dream_house_houses (
  owner uuid primary key references public.pinochle_players (id) on delete cascade,
  house jsonb not null,
  rev int not null default 1,
  code text unique,                -- the share link's secret, or null when not shared
  updated_at timestamptz not null default now()
);
alter table public.dream_house_houses enable row level security;
revoke all on public.dream_house_houses from anon, authenticated;

create or replace function public.dream_house_load() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('house', house, 'rev', rev, 'code', code) from public.dream_house_houses where owner = auth.uid()
$$;
-- Save. p_rev is the version this device started from; if another device saved since, nothing is changed and the newer one comes back.
create or replace function public.dream_house_save(p_house jsonb, p_rev int) returns jsonb language plpgsql security definer set search_path = '' as $$
declare h public.dream_house_houses;
begin
  if auth.uid() is null or not exists (select 1 from public.pinochle_players where id = auth.uid()) then raise exception 'not signed in'; end if;
  if p_house is null or jsonb_typeof(p_house) <> 'object' or jsonb_typeof(p_house -> 'rooms') is distinct from 'array' or length(p_house::text) > 40000 then raise exception 'bad house'; end if;
  insert into public.dream_house_houses (owner, house) values (auth.uid(), p_house) on conflict (owner) do nothing returning * into h;
  if h.owner is null then
    select * into h from public.dream_house_houses where owner = auth.uid() for update;
    if h.rev <> coalesce(p_rev, 0) then return jsonb_build_object('stale', true, 'house', h.house, 'rev', h.rev, 'code', h.code); end if;
    update public.dream_house_houses set house = p_house, rev = rev + 1, updated_at = now() where owner = auth.uid() returning * into h;
  end if;
  return jsonb_build_object('rev', h.rev, 'code', h.code);
end $$;
-- Turn the share link on (a new secret each time) or off.
create or replace function public.dream_house_share(p_on boolean) returns text language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_on then c := replace(replace(rtrim(encode(extensions.gen_random_bytes(9), 'base64'), '='), '+', 'a'), '/', 'b'); end if;
  update public.dream_house_houses set code = case when p_on then coalesce(code, c) end where owner = auth.uid() returning code into c;
  return c;
end $$;
-- Anyone with the link can look (signed in or not). Only the house comes back: not whose it is.
create or replace function public.dream_house_view(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select house from public.dream_house_houses where code = p_code and length(p_code) >= 10
$$;
revoke all on function public.dream_house_load(), public.dream_house_save(jsonb, int), public.dream_house_share(boolean), public.dream_house_view(text) from public, anon, authenticated;
grant execute on function public.dream_house_load(), public.dream_house_save(jsonb, int), public.dream_house_share(boolean) to authenticated;
grant execute on function public.dream_house_view(text) to anon, authenticated;
