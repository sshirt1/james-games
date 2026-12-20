-- James Games: the ⏰ game night reminders, every 5 minutes.
-- Asks supabase/functions/jg-push to send the reminders that are due (action 'nights_due': game nights starting in the
-- next 16 minutes that haven't had one yet; each is sent once). The home page and the game night page also ask
-- whenever someone opens them, so reminders still go out without this, just less reliably.
--
-- Needs stats/supabase/game_nights.sql and the jg-push function deployed with "Verify JWT" off.
-- Switches on two Supabase extensions: pg_cron (runs a job on a timer) and pg_net (lets the database make a web request).
-- Run this whole file once: Supabase → SQL Editor → New query → paste → Run. Safe to run again.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'jg-night-reminders';
select cron.schedule('jg-night-reminders', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://nktcagxllusndvldkdxn.supabase.co/functions/v1/jg-push',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"action": "nights_due"}'::jsonb
  );
$job$);
