-- Run once in Supabase > SQL Editor, after deploying the "daily-digest" function.
-- First enable the extensions: Database > Extensions > turn on "pg_cron" and "pg_net".
-- Replace <PROJECT-REF> (from your project URL) and <WEBHOOK_SECRET> (same value as the function's secret).
-- Cron times are UTC: '0 6 * * *' = 06:00 UTC every day.
select cron.schedule(
  'daily-agent-digest',
  '0 6 * * *',
  $$ select net.http_post(
       url     := 'https://nytfbnulvhhqfxkcabtt.supabase.co/functions/v1/daily-digest',
       headers := '{"Content-Type":"application/json","x-webhook-secret":"sb_secret_yiQTQNEyDIYphH16t9qc1w_3kcRRj2c"}'::jsonb,
       body    := '{}'::jsonb
     ) $$
);
-- To stop it later:  select cron.unschedule('daily-agent-digest');
