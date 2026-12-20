-- Optional, operator only. Enable Cron, Vault and pg_net first. Provision
-- sw_origin and sw_worker in Vault, never here. No business data in the body.
begin;
do $$
declare origin text; token text;
begin
  select decrypted_secret into strict origin from vault.decrypted_secrets where name='sw_origin';
  select decrypted_secret into strict token from vault.decrypted_secrets where name='sw_worker';
  if origin !~ '^https://[a-z0-9.-]+[.][a-z]+$' or token !~ '^[a-zA-Z0-9_-]{32,256}$' then
    raise exception 'Invalid scheduler settings';
  end if;
  if exists(select from pg_roles where rolname in ('anon','authenticated') and
    (has_table_privilege(oid,'vault.decrypted_secrets','select') or has_table_privilege(oid,'net.http_request_queue','select'))) then
    raise exception 'Restrict Vault and pg_net queue access before scheduling';
  end if;
end $$;
-- Pin the destination at installation. A changed Vault origin stops requests
-- until an operator verifies the domain and runs the installer again.
do $$
declare origin text;
begin
  select decrypted_secret into strict origin from vault.decrypted_secrets where name='sw_origin';
  perform cron.schedule('storywallah-lifecycle','30 seconds',format($job$
    select net.http_post(
      url := %L,
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || decrypted_secret),
      body := '{}'::jsonb,
      timeout_milliseconds := 59000
    ) from vault.decrypted_secrets where name='sw_worker'
      and exists(select from vault.decrypted_secrets where name='sw_origin' and decrypted_secret=%L);
  $job$,origin||'/api/telegram/worker',origin));
end $$;
commit;
-- To pause, run select cron.unschedule('storywallah-lifecycle');
