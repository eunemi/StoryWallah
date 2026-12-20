begin;
do $$
declare u uuid;v uuid;e uuid;ch uuid; j jsonb; args jsonb; t uuid:=gen_random_uuid(); stale uuid:=gen_random_uuid();n int;
begin
 select user_id into u from public.notification_preferences limit 1;
 select id into v from auth.users where id<>u limit 1;
 insert into public.user_roles(user_id,role) values(v,'owner') on conflict(user_id) do update set role='owner';
 perform set_config('request.jwt.claims',json_build_object('sub',u)::text,true);
 begin perform public.lifecycle_admin('overview','{}');raise exception 'Admin leak';exception when insufficient_privilege then null;end;
 update public.notification_preferences set access_reminders=true where user_id=u;
 insert into public.telegram_accounts(user_id,telegram_user_id) values(u,9876543201);
 perform set_config('request.jwt.claims',json_build_object('sub',v)::text,true);
 perform public.lifecycle_admin('template','{"kind":"custom_news","body":"Hello {customer}","enabled":true,"channels":["website"]}');
 begin perform public.lifecycle_admin('template','{"kind":"custom_news","body":"{secret}","enabled":true,"channels":["website"]}');raise exception 'unsafe variable';exception when others then if sqlerrm<>'Check template variables' then raise;end if;end;
 perform public.lifecycle_admin('test','{"kind":"custom_news"}');
 perform public.lifecycle_admin('reminders','{"hours":[168,72,24]}');
 perform public.lifecycle_worker('claim',jsonb_build_object('lease',stale));
 update sw_private.notification_jobs set locked_until=now()-interval '1 second';
 j:=public.lifecycle_worker('claim',jsonb_build_object('lease',t));
 if j->>'attempt' is distinct from '2' or j->>'medium' is distinct from 'website' then raise exception 'Lease recovery %',j;end if;
 perform public.lifecycle_worker('notice',jsonb_build_object('lease',stale,'body','stale'));
 perform public.lifecycle_worker('notice',jsonb_build_object('lease',t,'body','test'));
 if public.lifecycle_account('inbox','{"offset":0}')->0->>'body' is distinct from 'test' then raise exception 'Inbox';end if;
 perform public.lifecycle_account('read',j);
 args:=jsonb_build_object('id',u,'plan_id','emperor-month','days',10,'reason','Fixture');
 perform public.admin_save('customers',args,'grant');
 select id into strict e from public.entitlements where user_id=u;
 select channel_id into ch from sw_private.plan_channel_mappings where plan_id='emperor-month' limit 1;
 if not public.channel_access(u,ch) then raise exception 'Gift coverage';end if;
 update sw_private.telegram_channels set enabled=false where id=ch;
 if public.lifecycle_worker('may_remove',jsonb_build_object('tid',9876543201,'chat',(select chat_id from sw_private.telegram_channels where id=ch)))<>'false' then raise exception 'Permissions incident removed purchaser';end if;
 update sw_private.telegram_channels set enabled=true where id=ch;
 update public.entitlements set starts_at=now()-interval '9 days',expires_at=now()+interval '20 hours' where id=e;
 perform public.lifecycle_worker('tick','{}');
 perform public.lifecycle_worker('tick','{}');
 if (select count(*) from sw_private.notification_jobs where kind='reminder')<>3 then raise exception 'Reminder duplication';end if;
 update sw_private.notification_jobs set run_at=now()+interval '10 minutes' where kind<>'reminder' or medium<>'website';
 j:=public.lifecycle_worker('claim',jsonb_build_object('lease',t));
 if j->'vars'->>'range' is distinct from '1–1600' or j->'vars'->>'expiry' not like '% UTC' then raise exception 'Incorrect reminder context %',j;end if;
 perform public.admin_save('access',args||jsonb_build_object('id',e,'days',3),'extend');
 if exists(select from sw_private.notification_jobs where kind='reminder' and not cancelled) then raise exception 'Obsolete reminders';end if;
 perform public.admin_save('access',args||jsonb_build_object('id',e,'effective_at',now()+interval '3 hours'),'schedule');
 update public.entitlements set revoke_at=now()-interval '1 second' where id=e;
 if public.channel_access(u,ch) then raise exception 'Stale authorization';end if;
 perform public.lifecycle_worker('tick','{}');
 perform public.admin_save('access',args||jsonb_build_object('id',e,'effective_at',now()+interval '1 hour'),'restore');
 perform public.admin_save('customers',args,'grant');
 update public.entitlements set starts_at=now()-interval '61 minutes',expires_at=now()-interval '1 minute' where id=e;
 perform public.lifecycle_worker('tick','{}');
 if not public.channel_access(u,ch) or (select status from public.entitlements where id=e)<>'expired' then raise exception 'Overlapping access';end if;
 if not exists(select from sw_private.fulfillment_jobs where entitlement_id=e and kind='recheck' and state='done') then raise exception 'Obsolete removal';end if;
 update sw_private.fulfillment_jobs set state='running',attempts=1,lease=t where entitlement_id=e and kind='recheck';
 perform public.telegram_service('finish',jsonb_build_object('lease',t,'error','Telegram 403','delay',60));
 j:=public.lifecycle_admin('overview','{}');
 if j->'counts'->>'Expired awaiting removal' is distinct from '1' then raise exception 'Removal failure';end if;
 if not exists(select from sw_private.notification_jobs where user_id=v and kind='automation_alert') then raise exception 'No failure alert';end if;
 perform public.lifecycle_admin('retry',j->'failed'->0);
 update sw_private.fulfillment_jobs set state='running',lease=t,locked_until=now()+interval '3 minutes' where entitlement_id=e and kind='recheck';
 if public.lifecycle_worker('current',jsonb_build_object('lease',t,'tid',9876543201))<>'true' then raise exception 'Wrong lease';end if;
 perform public.lifecycle_worker('checkpoint',jsonb_build_object('lease',t,'chat',-90001));
 perform public.lifecycle_worker('yield',jsonb_build_object('lease',t));
 update sw_private.fulfillment_jobs set state='running',lease=stale where entitlement_id=e and kind='recheck';
 if public.lifecycle_worker('progress',jsonb_build_object('lease',stale))->'done' is distinct from '[-90001]'::jsonb then raise exception 'Lost channel progress';end if;
 perform public.lifecycle_worker('yield',jsonb_build_object('lease',stale));
 perform public.lifecycle_worker('heartbeat','{}');
 if public.lifecycle_admin('overview','{}')->>'healthy' is distinct from 'true' then raise exception 'No heartbeat';end if;
 perform public.lifecycle_worker('throttle','{"delay":10}');
 if public.lifecycle_worker('paused','{}')<>'true' then raise exception 'Ignored Telegram backoff';end if;
 perform public.admin_save('customers',args,'suspend');
 if public.channel_access(u,ch) then raise exception 'Suspended access';end if;
 perform public.admin_save('customers',args,'restore');
 perform set_config('request.jwt.claims',json_build_object('sub',u)::text,true);
 if public.lifecycle_account('inbox','{"offset":0}')<>'[]' then raise exception 'Other user history';end if;
 if public.lifecycle_account('access',jsonb_build_object('ids',jsonb_build_array(e)))->e::text->>'membership' is distinct from 'Removal pending' then raise exception 'Pending status';end if;
 begin perform public.admin_save('access',args||jsonb_build_object('id',e),'restore');raise exception 'Unauthorized';exception when insufficient_privilege then null;end;
 -- A burst after downtime, including a lifetime plan that must survive every sweep.
 with orders as (insert into public.orders(user_id,request_id,currency,subtotal_minor,discount_minor,total_minor,status,accepted_at)
 select u,gen_random_uuid(),'INR',0,0,0,'free',now() from generate_series(1,1001) returning id),
 items as (insert into public.order_items(order_id,user_id,plan_id,story_id,currency,plan_name,story_title,first_episode,last_episode,duration_unit,duration_count,activation,price_minor,terms)
 select id,u,'emperor-month','emperor','INR','Test','Test',1,1600,case when row_number() over()=1 then 'lifetime' else 'hour' end,
 case when row_number() over()=1 then null else 1 end,'immediate',0,'{}' from orders returning id,duration_unit)
 insert into public.entitlements(user_id,item_id,status,starts_at,expires_at)
 select u,id,'active',now()-interval '2 hours',case when duration_unit='hour' then now()-interval '1 hour' end from items;
 for n in 1..4 loop
  if sw_private.sweep(250)<>250 then raise exception 'Batch %',n;end if;
 end loop;
 if sw_private.sweep(250)<>0 or (select count(*) from public.entitlements where status='active' and expires_at is null)<>1 then raise exception 'Duplicate sweep or lifetime expiry';end if;
end $$;
set local role authenticated;
do $$ begin
 begin perform public.lifecycle_worker('tick','{}');raise exception 'Scheduler leaked';exception when insufficient_privilege then null;end;
end $$;
rollback;
