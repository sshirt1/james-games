-- 🍪 Treat Tray challenges (Dec 2026): adds 'treat-tray' to the three game lists that challenges go through.
-- The same functions as in stats/supabase/rivals.sql, guests.sql and bricks.sql (already changed there), so only these run. Safe to run again.

create or replace function public.jg_rivals(p_game text default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  with f as (
    select g.game, (select u from unnest(g.players) u where u <> auth.uid() limit 1) as other,
      case when coalesce(cardinality(g.winners), 0) <> 1 then 't' when auth.uid() = any (g.winners) then 'w' else 'l' end as o,
      g.updated_at as at
    from jg_async_games g
    where g.status = 'done' and auth.uid() = any (g.players) and cardinality(g.players) = 2
      and g.game in ('bonus-round', 'cryptograms', 'calc-quest', 'daily-five', 'word-shake', 'treat-tray')
      and (p_game is null or g.game = p_game)
  ), a as (
    select game, other, o, at from f union all select '*', other, o, at from f where p_game is null
  ), r as (
    select a.*, row_number() over w as rn, first_value(o) over w as lo from a
    window w as (partition by game, other order by at desc)
  ), s as (
    select game, other, count(*) filter (where o = 'w') as w, count(*) filter (where o = 'l') as l, count(*) filter (where o = 't') as t,
      max(lo) as lo, coalesce(min(rn) filter (where o <> lo) - 1, count(*)) as n, max(at) as last
    from r group by game, other
  )
  select coalesce(jsonb_agg(jsonb_build_object('game', game, 'id', other, 'w', w, 'l', l, 't', t, 's', lo, 'n', n, 'at', last) order by last desc), '[]'::jsonb)
  from s where other is not null;
$$;

create or replace function public.jg_async_offer(p_game text, p_label text, p_state jsonb, p_summary text default null, p_limit int default 72)
returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t text := left(replace(gen_random_uuid()::text, '-', ''), 16); h int := case when p_limit in (24, 72, 168) then p_limit else 72 end;
begin
  if me is null or not exists (select 1 from pinochle_players where id = me) then raise exception 'Not signed in.'; end if;
  if p_game not in ('bonus-round', 'cryptograms', 'calc-quest', 'daily-five', 'word-shake', 'treat-tray') then raise exception 'That game can’t be sent as a link.'; end if;
  if p_state is null or pg_column_size(p_state) > 300000 then raise exception 'The game is too big to save.'; end if;
  if (select count(*) from jg_async_offers where from_id = me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'That’s a lot of links today! Try again tomorrow.';
  end if;
  insert into jg_async_offers (token, game, label, from_id, state, summary, limit_hours, expires_at)
  values (t, p_game, left(coalesce(p_label, ''), 40), me, p_state, left(p_summary, 200), h, now() + make_interval(hours => h));
  return t;
end $$;

create or replace function public.jg_brick_duel() returns trigger language plpgsql security definer set search_path = '' as $$
declare p uuid;
begin
  begin
    if new.game not in ('cryptograms', 'calc-quest', 'bonus-round', 'daily-five', 'treat-tray') or new.status <> 'done' or old.status = 'done' or new.state ? 'quit' or jsonb_array_length(new.state -> 'r') < 2 then return null; end if;
    foreach p in array new.players loop
      perform public.jg_brick_play(p);
      perform public.jg_give_bricks(p, 'game', public.jg_brick_rule('game'), 'a:' || new.id);
      if cardinality(new.winners) = 1 and new.winners[1] = p then perform public.jg_give_bricks(p, 'win', public.jg_brick_rule('win'), 'wa:' || new.id); end if;
    end loop;
  exception when others then null;
  end;
  return null;
end $$;
