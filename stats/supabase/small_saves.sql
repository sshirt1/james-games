-- One small save per account and game, for little one-player games (pinochle/js/smallsave.js).
-- Comet Keys: stars and speed. Dragon Speller: words, spelling lists and dragons. Tick Tock Shop: levels, coins and decorations.
-- Mystery Colors: which pictures are done or started. Jam Room: up to 20 short songs, and (jam_room_songs) the notes of up to 20 songs added from a file.
-- Cryptograms: stars and best times, up to 8 half-done puzzles, and two settings.
-- Plate Spotter: up to 30 car trips and which states were ever seen.
-- Bonus Round: stars, best times, tries, and which race and challenge puzzles were played.
-- Math Mountain: points, tiers and lessons seen for each stop, the grade picked and placed into, and warm-up days.
-- Uses the shared accounts (pinochle_players). The page can only call these functions. Safe to run again.
create table if not exists public.jg_small_saves (
  owner uuid not null references public.pinochle_players (id) on delete cascade,
  game text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (owner, game)
);
alter table public.jg_small_saves enable row level security;
revoke all on public.jg_small_saves from anon, authenticated;

create or replace function public.jg_small_load(p_game text) returns jsonb language sql stable security definer set search_path = '' as $$
  select data from public.jg_small_saves where owner = auth.uid() and game = p_game
$$;
create or replace function public.jg_small_save(p_game text, p_data jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.pinochle_players where id = auth.uid()) then raise exception 'not signed in'; end if;
  if p_game is null or p_game not in ('mystery_colors', 'jam_room', 'jam_room_songs', 'comet_keys', 'dragon_speller', 'tick_tock_shop', 'cryptograms', 'firework_night', 'calc_quest', 'plate_spotter', 'bonus_round', 'pinball', 'math_mountain') then raise exception 'unknown game'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text) > 60000 then raise exception 'bad save'; end if;
  insert into public.jg_small_saves (owner, game, data) values (auth.uid(), p_game, p_data)
  on conflict (owner, game) do update set data = excluded.data, updated_at = now();
end $$;
revoke all on function public.jg_small_load(text), public.jg_small_save(text, jsonb) from public, anon, authenticated;
grant execute on function public.jg_small_load(text), public.jg_small_save(text, jsonb) to authenticated;
