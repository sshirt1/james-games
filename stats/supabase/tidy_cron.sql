-- 🧹 Every night (09:40 UTC), delete the timer's own logs older than 2 days. Supabase notes each run of every scheduled job
-- (hundreds a day) in cron.job_run_details and never clears them. The jobs don't need them; they only help find out why one failed.
-- Needs pg_cron (stats/supabase/game_nights_cron.sql). Safe to run again: the same name replaces the old schedule.
select cron.schedule('tidy-job-logs', '40 9 * * *', $j$delete from cron.job_run_details where start_time < now() - interval '2 days'$j$);
