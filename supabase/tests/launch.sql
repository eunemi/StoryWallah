begin;
do $$
declare uid uuid:=(select id from auth.users where email_confirmed_at is not null limit 1);
begin
  update auth.users set email='owner@local.test' where id=uid;
  perform set_config('request.jwt.claims',json_build_object('sub',uid,'role','authenticated')::text,true);
  if has_function_privilege('authenticated','sw_private.bootstrap_owner(uuid,text)','execute')
    or has_function_privilege('service_role','sw_private.bootstrap_owner(uuid,text)','execute')
    or has_function_privilege('anon','sw_private.bootstrap_owner(uuid,text)','execute') then raise exception 'Owner RPC exposed'; end if;
  begin
    perform sw_private.bootstrap_owner(uid,'wrong@local.test');
    raise exception 'Wrong identity accepted';
  exception when raise_exception then if sqlerrm<>'Verified identity required' then raise;end if;end;
end $$;
set local role authenticated;
do $$ begin
  begin perform public.publish_policy('contact','This user cannot publish text');raise exception 'Customer published';exception when insufficient_privilege then null;end;
  begin perform public.api_budget('auth',repeat('a',64));raise exception 'Budget compromised';exception when insufficient_privilege then null;end;
end $$;
reset role;
select sw_private.bootstrap_owner(auth.uid(),'owner@local.test');
set local role authenticated;
select public.publish_policy('contact','Open a ticket in the support area.');
reset role;
do $$begin
  if not exists(select from sw_private.audit_logs where action='bootstrap owner') then raise exception 'Missing audit event'; end if;
  delete from public.user_roles where user_id=auth.uid();
  begin perform sw_private.bootstrap_owner(auth.uid(),'owner@local.test');raise exception 'Owner repeated';
  exception when raise_exception then if sqlerrm<>'Ownership already provisioned' then raise;end if;end;
end $$;
set local role service_role;
do $$begin
  for n in 1..21 loop
    if public.api_budget('auth',repeat('a',64))<>(n<=20) then raise exception 'Budget failure';end if;
  end loop;
end $$;
rollback;
