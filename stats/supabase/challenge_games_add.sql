-- 📬 Adds games to the two lists of challenge games in the live database, without touching anything else:
--   jg_async_offer()  (stats/supabase/guests.sql)  the games that can be sent as a 🔗 challenge link
--   jg_brick_duel()   (stats/supabase/bricks.sql)  the challenges that pay 🧱 Bricks when they finish
-- It reads each function as it is now and only adds the names that are missing, so games other threads added stay.
-- Safe to run again. Change the list in the first line to add more games (also add them in those two files).
do $$
declare want text[] := array['mind-meter', 'two-truths', 'comet-keys']; fn text; def text; list text; g text; changed boolean;
begin
  foreach fn in array array['jg_async_offer', 'jg_brick_duel'] loop
    select pg_get_functiondef(p.oid) into def from pg_proc p where p.proname = fn and p.pronamespace = 'public'::regnamespace limit 1;
    if def is null then raise notice '% is not there yet', fn; continue; end if;
    list := substring(def from 'game not in \(([^)]*)\)');
    if list is null then raise exception 'Can''t find the list of games in %', fn; end if;
    changed := false;
    foreach g in array want loop
      if position(quote_literal(g) in list) = 0 then list := list || ', ' || quote_literal(g); changed := true; end if;
    end loop;
    if changed then execute regexp_replace(def, 'game not in \([^)]*\)', 'game not in (' || list || ')'); raise notice '% now takes %', fn, list; end if;
  end loop;
end $$;
