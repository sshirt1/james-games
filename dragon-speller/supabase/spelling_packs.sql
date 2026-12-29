-- 🔗 Dragon Speller's shared spelling lists: one link (?lists=<code>) opens someone's lists, in their order, for a whole class.
-- The person who made the link can change it later and everyone who has it gets the change. Anyone with the link can read it,
-- no account needed; it never says who made it. Page code: dragon-speller/packs.js. Safe to run again.
create table if not exists public.dragon_speller_packs (
  code text primary key,
  owner uuid not null references public.pinochle_players (id) on delete cascade,
  name text not null,
  lists jsonb not null,           -- [[id, name, [words]], …] in order
  updated_at timestamptz not null default now()
);
create index if not exists dragon_speller_packs_owner on public.dragon_speller_packs (owner);
alter table public.dragon_speller_packs enable row level security;
revoke all on public.dragon_speller_packs from anon, authenticated;

create or replace function public.dragon_pack_open(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('n', name, 'l', lists) from public.dragon_speller_packs where code = p_code
$$;

-- p_code null makes a new link. Gives back the code.
create or replace function public.dragon_pack_save(p_code text, p_name text, p_lists jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); nm text := btrim(left(coalesce(p_name, ''), 40)); l jsonb; c text;
begin
  if me is null or not exists (select 1 from public.pinochle_players where id = me) then raise exception 'not signed in'; end if;
  if nm = '' then raise exception 'Give your lists a name.'; end if;
  if jsonb_typeof(p_lists) is distinct from 'array' or length(p_lists::text) > 40000 then raise exception 'bad lists'; end if;
  if jsonb_array_length(p_lists) not between 1 and 40 then raise exception 'Pick 1 to 40 lists.'; end if;
  for l in select * from jsonb_array_elements(p_lists) loop
    if jsonb_typeof(l) is distinct from 'array' then raise exception 'bad list'; end if;
    if (jsonb_array_length(l) = 3 and (l ->> 0) ~ '^l[a-z0-9]{3,14}$' and length(l ->> 1) between 1 and 30 and jsonb_typeof(l -> 2) = 'array') is not true then raise exception 'bad list'; end if;
    if jsonb_array_length(l -> 2) not between 1 and 40 or exists (select 1 from jsonb_array_elements(l -> 2) w where jsonb_typeof(w) <> 'string' or (w #>> '{}') !~ '^[a-z][a-z''-]{0,18}$') then raise exception 'bad words'; end if;
  end loop;
  if p_code is not null then
    update public.dragon_speller_packs set name = nm, lists = p_lists, updated_at = now() where code = p_code and owner = me returning code into c;
    if c is null then raise exception 'link gone'; end if;
    return c;
  end if;
  if (select count(*) from public.dragon_speller_packs where owner = me) >= 10 then raise exception 'You have 10 links already. Stop sharing one first.'; end if;
  c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.dragon_speller_packs (code, owner, name, lists) values (c, me, nm, p_lists);
  return c;
end $$;

create or replace function public.dragon_pack_stop(p_code text) returns void language sql security definer set search_path = '' as $$
  delete from public.dragon_speller_packs where code = p_code and owner = auth.uid()
$$;
revoke all on function public.dragon_pack_open(text), public.dragon_pack_save(text, text, jsonb), public.dragon_pack_stop(text) from public, anon, authenticated;
grant execute on function public.dragon_pack_open(text) to anon, authenticated;
grant execute on function public.dragon_pack_save(text, text, jsonb), public.dragon_pack_stop(text) to authenticated;
