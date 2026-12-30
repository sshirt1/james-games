-- James Games: ⏰ the take-your-time games' clock, every 10 minutes (stats/supabase/time_limits.sql).
--   1. Ends the games whose time ran out, right in the database (so it works even if notifications don't).
--   2. Only when there's something to say, asks supabase/functions/jg-push (action 'async_due') to send the 🔔:
--      "time is almost up" and "⏰ … ran out of time". jg_async_due() claims each one once.
--   3. 🧹 Tidies up: link challenges nobody took (stats/supabase/guests.sql) and guest players who never played a game.
--
-- Needs time_limits.sql, guests.sql and the jg-push function deployed with "Verify JWT" off. Safe to run again.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname in ('jg-async-clock', 'jg-async-tidy');
select cron.schedule('jg-async-clock', '*/10 * * * *', $job$
  select public.jg_async_expire();
  select net.http_post(
    url := 'https://nktcagxllusndvldkdxn.supabase.co/functions/v1/jg-push',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"action": "async_due"}'::jsonb
  )
  where exists (select 1 from public.jg_async_games where status = 'done' and pushed < version and state ? 'late' and updated_at > now() - interval '1 day')
     or exists (select 1 from public.jg_async_games where status = 'active' and reminded < version and deadline > now()
                and deadline <= now() + case when limit_hours <= 24 then interval '6 hours' else interval '1 day' end);
$job$);
select cron.schedule('jg-async-tidy', '17 * * * *', $job$ select public.jg_guest_tidy(); $job$);
