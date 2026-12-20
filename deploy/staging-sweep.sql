-- For a fresh, isolated staging project while external dispatch is disabled.
-- Does not create a successful HTTP worker heartbeat.
select cron.schedule('storywallah-staging-sweep', '30 seconds',
  $$select public.lifecycle_worker('tick','{}'::jsonb);$$);
-- Before enabling the full worker run
-- select cron.unschedule('storywallah-staging-sweep');
