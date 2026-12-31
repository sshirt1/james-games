-- James Games: 🔔 the two notifications that come from a clock (stats/supabase/notify_prefs.sql), every 10 minutes:
--   ⌛ Bricks from a friend that disappear within the hour, and 🧩 the once-a-day reminder for today's puzzles.
-- Only when jg_push_extra_waiting() finds something to send does it call supabase/functions/jg-push (action 'extra_due'),
-- so an empty check costs one small query and no function call. jg_gifts_due() and jg_daily_due() claim each one once.
-- Needs notify_prefs.sql and the jg-push function deployed with "Verify JWT" off. Safe to run again.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'jg-push-extra';
select cron.schedule('jg-push-extra', '*/10 * * * *', $job$
  select net.http_post(
    url := 'https://nktcagxllusndvldkdxn.supabase.co/functions/v1/jg-push',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"action": "extra_due"}'::jsonb
  )
  where public.jg_push_extra_waiting();
$job$);
