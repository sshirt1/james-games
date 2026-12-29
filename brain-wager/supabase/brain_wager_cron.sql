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
  )
  -- only when one is due (the same tests as brain_wager_due()), so an empty check costs nothing
  where exists (select 1 from public.brain_wager_rounds rd join public.brain_wager_events e on e.id = rd.event_id
    where not e.deleted and rd.closes_at > now() and (
      (rd.pushed_at is null and rd.opens_at <= now() and rd.opens_at > now() - interval '1 day' and (rd.no > 1 or rd.opens_at > e.created_at + interval '10 minutes'))
      or (rd.reminded_at is null and rd.closes_at <= now() + interval '12 hours' and rd.closes_at - rd.opens_at >= interval '36 hours')));
$job$);
