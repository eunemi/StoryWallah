begin;

-- Run only from an authorized database operator session. A permanent marker
-- prevents re-opening provisioning if an Auth identity is later deleted.
create table sw_private.owner_bootstrap (
  singleton boolean primary key default true check(singleton),
  completed_at timestamptz not null default now()
);
alter table sw_private.owner_bootstrap enable row level security;
revoke all on sw_private.owner_bootstrap from public, anon, authenticated, service_role;
insert into sw_private.owner_bootstrap(singleton)
select true where exists(select from public.user_roles where role='owner');

create function sw_private.bootstrap_owner(uid uuid, verified_email text) returns void
language plpgsql security invoker set search_path='' as $$
begin
  if nullif(trim(verified_email),'') is null then raise exception 'Verified identity required'; end if;
  perform 1 from auth.users where id=uid and lower(email)=lower(trim(verified_email))
    and email_confirmed_at is not null and (banned_until is null or banned_until<=now()) for update;
  if not found then raise exception 'Verified identity required'; end if;
  insert into sw_private.owner_bootstrap(singleton) values(true) on conflict do nothing;
  if not found or exists(select from public.user_roles where role='owner') then
    raise exception 'Ownership already provisioned';
  end if;
  insert into public.user_roles(user_id,role) values(uid,'owner')
    on conflict(user_id) do update set role='owner';
  insert into sw_private.audit_logs(action,resource,resource_id,reason)
    values('bootstrap owner','staff',uid::text,'Database operator '||session_user);
end $$;
revoke all on function sw_private.bootstrap_owner(uuid,text) from public,anon,authenticated,service_role;

-- Plain text only. The existing public_settings policy exposes published rows.
create function public.publish_policy(slug text, content text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not sw_private.allowed('settings') then raise insufficient_privilege; end if;
  if slug is null or slug not in ('terms','privacy','refunds','contact','access','renewals','telegram','ownership')
    or content is null or length(trim(content)) not between 20 and 12000 then
    raise invalid_parameter_value;
  end if;
  insert into public.site_settings(key,value,is_public)
    values('policy_'||slug, to_jsonb(trim(content)),true)
    on conflict(key) do update set value=excluded.value,is_public=true,updated_at=now();
  insert into sw_private.audit_logs(actor_id,action,resource,resource_id)
    values(auth.uid(),'publish','settings','policy_'||slug);
end $$;
revoke all on function public.publish_policy(text,text) from public,anon,authenticated,service_role;
grant execute on function public.publish_policy(text,text) to authenticated;

-- Anonymous endpoint budgets are keyed by server-generated HMACs. Old rows
-- share the existing lifecycle cleanup. Never store a raw network address.
create function public.api_budget(bucket text,fingerprint text) returns boolean
language plpgsql security definer set search_path='' as $$
declare total integer;
begin
  if bucket is null or bucket not in ('auth','actions','api') or fingerprint is null or fingerprint !~ '^[a-f0-9]{64}$' then
    raise invalid_parameter_value;
  end if;
  insert into sw_private.checkout_limits as l(actor) values('ip:'||bucket||':'||fingerprint)
  on conflict(actor) do update set
    hits=case when l.window_start<=now()-interval '1 minute' then 1 else least(l.hits+1,301) end,
    window_start=case when l.window_start<=now()-interval '1 minute' then now() else l.window_start end
  returning hits into total;
  return total<=case bucket when 'auth' then 20 when 'actions' then 120 else 300 end;
end $$;
revoke all on function public.api_budget(text,text) from public,anon,authenticated,service_role;
grant execute on function public.api_budget(text,text) to service_role;
commit;
