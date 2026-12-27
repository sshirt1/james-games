-- Treat Tray: solved puzzles and the puzzle being played, on the player's account.
-- Uses the shared accounts (pinochle_players). The page can only call these functions. Safe to run again.
create table if not exists public.treat_tray_saves (
  owner uuid primary key references public.pinochle_players (id) on delete cascade,
  done jsonb not null default '{}'::jsonb,   -- {puzzle: 2 = no hints, 1 = with hints}
  cur jsonb,                                 -- the unfinished puzzle, or null
  updated_at timestamptz not null default now()
);
alter table public.treat_tray_saves enable row level security;
revoke all on public.treat_tray_saves from anon, authenticated;

create or replace function public.treat_tray_load() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('done', done, 'cur', cur) from public.treat_tray_saves where owner = auth.uid()
$$;
-- Save. Solved puzzles are added to what the account has (the better result stays), so two devices never undo each other.
create or replace function public.treat_tray_save(p_done jsonb, p_cur jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare old jsonb; new_done jsonb; c jsonb := nullif(p_cur, 'null'::jsonb);
begin
  if auth.uid() is null or not exists (select 1 from public.pinochle_players where id = auth.uid()) then raise exception 'not signed in'; end if;
  if jsonb_typeof(p_done) is distinct from 'object' or length(p_done::text) > 6000 or (c is not null and (jsonb_typeof(c) <> 'object' or length(c::text) > 2000)) then raise exception 'bad save'; end if;
  insert into public.treat_tray_saves (owner) values (auth.uid()) on conflict (owner) do nothing;
  select done into old from public.treat_tray_saves where owner = auth.uid() for update;
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) into new_done from (
    select k, max(v) as v from (
      select key as k, value::int as v from jsonb_each_text(old)
      union all select key, value::int from jsonb_each_text(p_done) where key ~ '^\d{1,3}$' and value in ('1', '2')) a group by k) b;
  update public.treat_tray_saves set done = new_done, cur = c, updated_at = now() where owner = auth.uid();
  return jsonb_build_object('done', new_done);
end $$;
revoke all on function public.treat_tray_load(), public.treat_tray_save(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.treat_tray_load(), public.treat_tray_save(jsonb, jsonb) to authenticated;
