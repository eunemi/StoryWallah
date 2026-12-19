-- Owner-only integration test. All simulated gateway, channel and entitlement rows roll back.
begin;
set local timezone='Asia/Kolkata';
do $$
declare u uuid; other_user uuid; ch uuid; second_ch uuid; other_ch uuid;
 key_id uuid:=gen_random_uuid(); oid uuid; a uuid; e uuid; i uuid; t timestamptz; other_order uuid; bad uuid;
begin
 select id into strict u from auth.users where email_confirmed_at is not null limit 1;
 select id into strict other_user from auth.users where id<>u and email_confirmed_at is not null limit 1;
 perform set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true);
 perform set_config('test.other_id',other_user::text,true);
 insert into sw_private.telegram_channels(chat_id,story_id,first_episode,last_episode,enabled,permissions_verified_at)
 values(-91001,'emperor',1,800,true,now()) returning id into ch;
 insert into sw_private.telegram_channels(chat_id,story_id,first_episode,last_episode,enabled,permissions_verified_at)
 values(-91002,'emperor',801,1600,true,now()) returning id into second_ch;
 insert into sw_private.telegram_channels(chat_id,story_id,first_episode,last_episode,enabled,permissions_verified_at)
 select -91003,id,1,episodes,true,now() from public.stories where id='garud' returning id into other_ch;
 insert into sw_private.plan_channel_mappings values('emperor-month',ch),('garud-month',other_ch);
 begin
  perform public.prepare_order(u,key_id,'emperor-month',null,null,null);
  raise exception 'Accepted missing episode range';
 exception when check_violation then null; end;
 if exists(select from public.orders where request_id=key_id) then raise exception 'Partial order survived'; end if;
 begin
  insert into sw_private.plan_channel_mappings values('emperor-month',other_ch);
  raise exception 'Cross-story channel assignment';
 exception when check_violation then null; end;
 insert into sw_private.plan_channel_mappings values('emperor-month',second_ch);
 begin
  update public.access_plans set last_episode=1200 where id='emperor-month';
  raise exception 'Partial channel accepted';
 exception when check_violation then null; end;
 begin
  update public.access_plans set last_episode=1601 where id='emperor-quarter';
  raise exception 'Invalid episode range';
 exception when check_violation then null; end;
 begin
  update public.access_plans set selling_minor=-10 where id='emperor-month';
  raise exception 'Negative price accepted';
 exception when check_violation then null; end;
 insert into sw_private.coupons(code,currency,percent_bps,active,max_uses) values('SW10','INR',1000,true,1);
 oid:=public.prepare_order(u,key_id,'emperor-month',null,'SW10',null);
 set constraints all immediate;
 set constraints all deferred;
 insert into sw_private.coupons(code,currency,percent_bps,active,plan_id) values('SWPLAN','INR',1000,true,'garud-month');
 begin
  perform public.prepare_order(u,gen_random_uuid(),'emperor-month',null,'SWPLAN',null);
  set constraints all immediate;
  raise exception 'Wrong coupon eligibility';
 exception when raise_exception then
  if sqlerrm <> 'Coupon not eligible' then raise; end if;
 end;
 if oid<>public.prepare_order(u,key_id,'emperor-month',null,'SW10',null) then raise exception 'Request replay'; end if;
 if (select total_minor from public.orders where id=oid)<>11700 then raise exception 'Coupon arithmetic'; end if;
 begin
  perform public.prepare_order(u,key_id,'emperor-month',null,null,null);
  raise exception 'Changed request replay';
 exception when invalid_parameter_value then null; end;
 other_order:=public.prepare_order(other_user,gen_random_uuid(),null,'legends',null,null);
 if (select total_minor from public.orders where id=other_order)<>16900 or
  (select count(*) from public.order_items where order_id=other_order)<>2 then raise exception 'Bundle pricing'; end if;
 if not public.record_capture(other_order,'test','bundle','test-bundle',16900,'INR') then raise exception 'Missing capture'; end if; if
 (select count(*) from public.entitlements where user_id=other_user)<>2 then raise exception 'Bundle fulfillment'; end if;
 update sw_private.fulfillment_jobs set attempts=1,state='failed' where kind='grant';
 if not exists(select from sw_private.a_jobs where retry_history like '%Attempt 1 · failed%') then raise exception 'Retry history missing';end if;
 perform set_config('test.other_order',other_order::text,true);
 select id into strict i from public.order_items where order_id=oid;
 begin
  update public.order_items set price_minor=1 where id=i;
  raise exception 'Mutable item';
 exception when check_violation then null; end;
 update public.access_plans set selling_minor=15000,duration_count=60 where id='emperor-month';
 delete from sw_private.plan_channel_mappings where plan_id='emperor-month';
 if (select price_minor from public.order_items where id=i)<>13000 or
   (select count(*) from sw_private.item_channels where item_id=i)<>2 then raise exception 'Snapshot changed'; end if;
 begin
  perform public.record_capture(oid,'test','tx','evt',1,'INR'); raise exception 'Wrong amount';
 exception when invalid_parameter_value then null; end;
 begin
  perform public.record_capture(oid,'test','tx','evt',11700,'USD'); raise exception 'Wrong currency';
 exception when invalid_parameter_value then null; end;
 if not public.record_capture(oid,'test','tx','evt',11700,'INR') or public.record_capture(oid,'test','tx','evt',11700,'INR')
  or public.record_capture(oid,'test','tx','evt-extra',11700,'INR') then raise exception 'Idempotency failed'; end if;
 select id,expires_at into strict e,t from public.entitlements where item_id=i;
 if public.channel_access(u,ch) then raise exception 'Unverified customer';end if;
 insert into public.telegram_accounts(user_id,telegram_user_id) values(u,574010);
 if t is distinct from now()+interval '30 days' or not public.channel_access(u,ch)
  or (select count(*) from sw_private.fulfillment_jobs where entitlement_id=e and kind='grant')<>1
 then raise exception 'Incorrect fulfillment'; end if;
 if sw_private.ends_at('2024-01-31 22:00Z','month',1) is distinct from '2024-02-29 22:00Z'::timestamptz
    or sw_private.ends_at(now(),'hour',2)<>now()+interval '2 hours'
    or sw_private.ends_at(now(),'lifetime',null) is not null then raise exception 'UTC duration'; end if;
 insert into sw_private.plan_channel_mappings values('emperor-quarter',ch),('emperor-quarter',second_ch);
 update public.access_plans set activation='first_join',window_hours=24 where id='emperor-quarter';
 a:=public.prepare_order(u,gen_random_uuid(),'emperor-quarter',null,null,null);
 begin
  perform public.record_capture(a,'test','tx-2','evt',28900,'INR'); raise exception 'Reused payment event';
 exception when unique_violation then null; end;
 perform public.record_capture(a,'test','tx-2','evt-2',28900,'INR');
 select id into strict bad from public.entitlements where user_id=u and status='pending';
 begin
  perform public.activate_join(bad,u,ch); raise exception 'Unverified join';
 exception when insufficient_privilege then null; end;

 insert into sw_private.channel_memberships(channel_id,user_id,status,last_verified_at) values(ch,u,'joined',now());
 if not public.activate_join(bad,u,ch) or public.activate_join(bad,u,ch) then raise exception 'Join replay'; end if;
 update public.entitlements set starts_at=now()-interval '30 days',expires_at=now() where id=e;
 if not public.channel_access(u,ch) then raise exception 'Overlapping access lost'; end if;
 update public.entitlements set status='suspended' where id=bad;
 if public.channel_access(u,ch) then raise exception 'Expired or suspended access honored'; end if;
 a:=public.prepare_order(u,gen_random_uuid(),'emperor-quarter',null,null,null);
 perform public.record_capture(a,'test','tx-3','evt-3',28900,'INR');
 update public.entitlements set activation_deadline=now() where user_id=u and status='pending' returning id into bad;
 if public.activate_join(bad,u,ch) then raise exception 'Late activation'; end if; if (select status from public.entitlements where id=bad)<>'expired'
  then raise exception 'Expired activation window'; end if;
 update public.access_plans set duration_count=null,duration_unit='lifetime',window_hours=null,activation='immediate' where id='emperor-quarter';
 a:=public.prepare_order(u,gen_random_uuid(),'emperor-quarter',null,null,null);
 perform public.record_capture(a,'test','tx-4','evt-4',28900,'INR');
 if not public.channel_access(u,ch) then raise exception 'Lifetime access'; end if;
end $$;
set local role authenticated;
do $$ declare other_id uuid:=current_setting('test.other_id')::uuid;
begin
 if not exists(select from public.order_history where user_id=auth.uid()) or
    not exists(select from public.library_access where user_id=auth.uid()) or
    exists(select from public.orders where user_id=other_id) or exists(select from public.order_items where user_id=other_id)
    or exists(select from public.entitlements where user_id=other_id) or exists(select from public.library_access where user_id=other_id)
    or exists(select from public.order_history where user_id=other_id) then raise exception 'History isolation failed'; end if;
end $$;
rollback;
