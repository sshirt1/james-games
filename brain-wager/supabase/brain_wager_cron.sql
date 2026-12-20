-- 🧠 Brain Wager: every 5 minutes, close the rounds and tournaments that are over (so their results, medals and
-- champions are saved even if nobody opens them), and send the 🔔 notifications that are due: "Round 2 is ready!" when
-- a tournament round opens, and "Round 2 closes soon" to players who haven't finished it (supabase/functions/jg-push,
-- action 'trivia_due', which calls brain_wager_due()).
--
-- Needs brain-wager/supabase/brain_wager.sql, and jg-push deployed with "Verify JWT" off. Uses pg_cron and pg_net
-- (stats/supabase/game_nights_cron.sql switches them on too).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname in ('brain-wager-settle', 'brain-wager-push');
select cron.schedule('brain-wager-settle', '*/5 * * * *', $job$ select public.brain_wager_settle(); $job$);
select cron.schedule('brain-wager-push', '2-59/5 * * * *', $job$
  select net.http_post(
    url := 'https://nktcagxllusndvldkdxn.supabase.co/functions/v1/jg-push',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"action": "trivia_due"}'::jsonb
  );
$job$);
