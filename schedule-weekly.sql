-- Run once in Supabase > SQL Editor, after deploying the "weekly-owner-summary" function
-- (pg_cron and pg_net must already be enabled; see schedule-digest.sql).
-- Replace <PROJECT-REF> and <WEBHOOK_SECRET>. Cron times are UTC: '0 7 * * 1' = Mondays at 07:00 UTC.
select cron.schedule(
  'weekly-owner-summary',
  '0 7 * * 1',
  $$ select net.http_post(
       url     := 'https://nytfbnulvhhqfxkcabtt.supabase.co/functions/v1/weekly-owner-summary',
       headers := '{"Content-Type":"application/json","x-webhook-secret":"sb_secret_yiQTQNEyDIYphH16t9qc1w_3kcRRj2c"}'::jsonb,
       body    := '{}'::jsonb
     ) $$
);
-- To stop it later:  select cron.unschedule('weekly-owner-summary');
