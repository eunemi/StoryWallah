begin;
-- Every definer below has a fixed search path and a narrow EXECUTE grant at the end.
create function public.save_profile(p_name text,p_avatar text,p_language text,p_updates boolean,p_reminders boolean)
returns void language plpgsql security invoker set search_path='' as $$
begin
 insert into public.profiles(user_id,display_name,avatar,language) values(auth.uid(),trim(p_name),p_avatar,p_language)
 on conflict(user_id) do update set display_name=excluded.display_name,avatar=excluded.avatar,language=excluded.language;
 insert into public.notification_preferences(user_id,story_updates,access_reminders) values(auth.uid(),p_updates,p_reminders)
 on conflict(user_id) do update set story_updates=excluded.story_updates,access_reminders=excluded.access_reminders;
end $$;

create function public.manage_mapping(p_plan text,p_channel uuid,p_attach boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not sw_private.staff(array['administrator']) then raise insufficient_privilege; end if;
 perform 1 from public.access_plans where id=p_plan for update;
 if p_attach then
  insert into sw_private.plan_channel_mappings values(p_plan,p_channel) on conflict do nothing;
 else
  delete from sw_private.plan_channel_mappings where plan_id=p_plan and channel_id=p_channel;
 end if;
 insert into sw_private.audit_logs(actor_id,action,resource,resource_id)
 values(auth.uid(),case when p_attach then 'attach' else 'detach' end,'plan_channel_mappings',p_plan);
end $$;

-- One plan or one bundle. Prices and terms are read and locked here, never taken from an HTTP caller.
create function public.prepare_order(p_user uuid,p_key uuid,p_plan text,p_bundle text,p_coupon text,p_renewal uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 b public.bundles; promo sw_private.coupons; p public.access_plans; s public.stories;
 oid uuid; iid uuid; ids text[]; subtotal bigint:=0; discount bigint:=0; amount bigint;
 cur text; coverage int4multirange; old_plan text;
begin
 if num_nonnulls(p_plan,p_bundle)<>1 or (p_bundle is not null and p_renewal is not null) then
   raise exception 'Select a plan or bundle' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||p_key::text,0));
 select id into oid from public.orders where user_id=p_user and request_id=p_key;
 if found then
   if not exists(select from public.orders o join public.order_items i on i.order_id=o.id
      left join sw_private.coupon_redemptions r on r.order_id=o.id left join sw_private.coupons c on c.id=r.coupon_id
      where o.id=oid and o.bundle_id is not distinct from p_bundle and (p_plan is null or i.plan_id=p_plan)
      and i.renewal_of is not distinct from p_renewal and c.code is not distinct from p_coupon)
     then raise exception 'Idempotency key reused' using errcode='22023'; end if;
   return oid;
 end if;
 if p_bundle is not null then
   select * into strict b from public.bundles where id=p_bundle and active
    and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()) for update;
   perform 1 from public.bundle_items where bundle_id=b.id for share;
   select array_agg(plan_id order by plan_id) into ids from public.bundle_items where bundle_id=b.id;
   if coalesce(cardinality(ids),0) not between 2 and 30 then raise exception 'Incomplete bundle'; end if;
 else ids:=array[p_plan]; end if;
 if p_renewal is not null then
   select i.plan_id into strict old_plan from public.entitlements e join public.order_items i on i.id=e.item_id
   where e.id=p_renewal and e.user_id=p_user and e.status in ('active','expired') and i.duration_unit<>'lifetime';
   if old_plan<>p_plan then raise exception 'Invalid renewal' using errcode='22023'; end if;
 end if;
 -- Lock in a consistent order. Mapping writes also lock the plan.
 perform 1 from public.access_plans where id=any(ids) order by id for update;
 perform 1 from public.stories where id in(select story_id from public.access_plans where id=any(ids)) order by id for share;
 select sum(case when p_renewal is not null then coalesce(renewal_minor,selling_minor) else selling_minor end),min(currency)
 into subtotal,cur from public.access_plans where id=any(ids);
 if subtotal is null then raise exception 'Unknown plan' using errcode='22023'; end if;
 if b.id is not null then discount:=subtotal-b.selling_minor; end if;
 if discount<0 then raise exception 'Bundle exceeds component prices'; end if;
 if p_coupon is not null then
   select * into strict promo from sw_private.coupons where code=p_coupon and active and currency=cur
    and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()) for update;
   if promo.max_uses is not null and (select count(*) from sw_private.coupon_redemptions where coupon_id=promo.id)>=promo.max_uses
    then raise exception 'Coupon limit reached'; end if;
   discount:=discount+coalesce(promo.fixed_minor,floor((subtotal-discount)::numeric*promo.percent_bps/10000)::bigint);
 end if;
 insert into public.orders(user_id,request_id,bundle_id,currency,subtotal_minor,discount_minor,total_minor)
 values(p_user,p_key,p_bundle,cur,subtotal,discount,subtotal-discount) returning id into oid;
 if promo.id is not null then insert into sw_private.coupon_redemptions(coupon_id,user_id,order_id) values(promo.id,p_user,oid); end if;
 for p in select * from public.access_plans where id=any(ids) order by id loop
   select * into strict s from public.stories where id=p.story_id and visibility='published';
   if not p.active or p.starts_at>now() or p.ends_at<=now() then raise exception 'Plan unavailable'; end if;
   amount:=case when p_renewal is not null then coalesce(p.renewal_minor,p.selling_minor) else p.selling_minor end;
   insert into public.order_items(order_id,user_id,plan_id,story_id,plan_name,story_title,currency,price_minor,
    first_episode,last_episode,duration_unit,duration_count,activation,window_hours,terms,renewal_of)
   values(oid,p_user,p.id,p.story_id,p.name,s.title,p.currency,amount,p.first_episode,p.last_episode,
    p.duration_unit,p.duration_count,p.activation,p.window_hours,
    jsonb_build_object('description',p.description,'selling_minor',p.selling_minor,'original_minor',p.original_minor,
      'renewal_minor',p.renewal_minor,'starts_at',p.starts_at,'ends_at',p.ends_at,'bundle_title',b.title,
      'bundle_minor',b.selling_minor,'coupon',promo.code),p_renewal) returning id into iid;
   insert into sw_private.item_channels(item_id,channel_id)
    select iid,c.id from sw_private.plan_channel_mappings m join sw_private.telegram_channels c on c.id=m.channel_id
    where m.plan_id=p.id and c.enabled and c.permissions_verified_at is not null order by c.id for share of c;
   select range_agg(int4range(c.first_episode,c.last_episode,'[]')) into coverage
    from sw_private.item_channels m join sw_private.telegram_channels c on c.id=m.channel_id where m.item_id=iid;
   if coverage is distinct from int4multirange(int4range(p.first_episode,p.last_episode,'[]')) then
     raise exception 'Verified channels do not exactly cover plan' using errcode='23514'; end if;
 end loop;
 return oid;
end $$;

create function sw_private.ends_at(t timestamptz,unit text,n int)
returns timestamptz language sql immutable set search_path='' as $$
 select ((t at time zone 'UTC')+case unit when 'hour' then make_interval(hours=>n)
  when 'day' then make_interval(days=>n) when 'month' then make_interval(months=>n) end) at time zone 'UTC'
$$;
-- Called only by the trusted capture and first-join transactions. Serialize by customer and plan.
create function sw_private.activate(eid uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare e public.entitlements; i public.order_items; start_time timestamptz:=now(); finish timestamptz;
begin
 select * into strict e from public.entitlements where id=eid for update;
 if e.status<>'pending' then return false; end if;
 if e.activation_deadline<=now() then
  update public.entitlements set status='expired' where id=eid;
  insert into sw_private.access_events(entitlement_id,event_key,kind) values(eid,'timeout:'||eid,'expired');
  return false;
 end if;
 select * into strict i from public.order_items where id=e.item_id;
 perform pg_advisory_xact_lock(hashtextextended(e.user_id::text||i.plan_id,1));
 if e.renews_id is not null then
   select greatest(now(),max(prev.expires_at)) into start_time from public.entitlements prev
    join public.order_items pi on pi.id=prev.item_id
    where prev.user_id=e.user_id and pi.plan_id=i.plan_id and prev.status='active';
 end if;
 finish:=sw_private.ends_at(start_time,i.duration_unit,i.duration_count);
 update public.entitlements set status='active',starts_at=start_time,expires_at=finish where id=eid;
 insert into sw_private.access_events(entitlement_id,event_key,kind) values(eid,'activate:'||eid,'activated');
 if finish is not null then insert into sw_private.fulfillment_jobs(entitlement_id,kind,run_at)
  values(eid,'recheck',finish) on conflict(entitlement_id,kind) do update set run_at=excluded.run_at,state='queued'; end if;
 return true;
end $$;

-- Accept only a future server adapter's verified capture, never an untrusted browser callback.
create function public.record_capture(p_order uuid,p_gateway text,p_transaction text,p_event text,p_minor bigint,p_currency text)
returns boolean language plpgsql security definer set search_path='' as $$
declare o public.orders; i public.order_items; pay sw_private.payments; eid uuid; prior uuid;
begin
 if p_event is null or p_transaction is null or p_gateway is null then raise exception 'Missing payment identity'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_gateway||':'||p_event,2));
 select * into strict o from public.orders where id=p_order for update;
 if p_minor is distinct from o.total_minor or p_currency is distinct from o.currency then
   raise exception 'Payment mismatch' using errcode='22023'; end if;
 select * into pay from sw_private.payments where gateway=p_gateway and transaction_id=p_transaction for update;
 select payment_id into prior from sw_private.payment_events where gateway=p_gateway and event_id=p_event;
 if prior is not null and prior is distinct from pay.id then raise exception 'Conflicting event' using errcode='23505'; end if;
 if pay.id is not null then
   if pay.order_id<>o.id or pay.amount_minor<>p_minor or pay.state not in ('captured','refunded','partially_refunded')
     then raise exception 'Conflicting transaction' using errcode='23505'; end if;
   insert into sw_private.payment_events(gateway,event_id,payment_id,event_type)
    values(p_gateway,p_event,pay.id,'captured') on conflict do nothing;
   return false;
 end if;
 if o.status not in ('pending','payment_processing') then raise exception 'Order is not payable' using errcode='23514'; end if;
 insert into sw_private.payments(order_id,gateway,transaction_id,amount_minor,currency,state)
  values(o.id,p_gateway,p_transaction,p_minor,p_currency,'captured') returning * into pay;
 insert into sw_private.payment_events(gateway,event_id,payment_id,event_type) values(p_gateway,p_event,pay.id,'captured');
 update public.orders set status='paid',paid_minor=p_minor where id=o.id;
 for i in select * from public.order_items where order_id=o.id order by plan_id loop
  insert into public.entitlements(user_id,item_id,renews_id,status,activation_deadline)
   values(o.user_id,i.id,i.renewal_of,'pending',now()+make_interval(hours=>i.window_hours)) returning id into eid;
  insert into sw_private.fulfillment_jobs(entitlement_id,kind) values(eid,'grant');
  if i.activation='immediate' then perform sw_private.activate(eid);
  elsif i.window_hours is not null then
    insert into sw_private.fulfillment_jobs(entitlement_id,kind,run_at) values(eid,'recheck',now()+make_interval(hours=>i.window_hours));
  end if;
 end loop;
 if not found then raise exception 'Order has no items'; end if;
 return true;
end $$;

create function public.activate_join(p_entitlement uuid,p_user uuid,p_channel uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.entitlements e join sw_private.item_channels m on m.item_id=e.item_id
  join sw_private.channel_memberships cm on cm.user_id=e.user_id and cm.channel_id=m.channel_id
  join public.telegram_accounts a on a.user_id=e.user_id
  where e.id=p_entitlement and e.user_id=p_user and m.channel_id=p_channel and cm.status='joined'
   and cm.last_verified_at>=greatest(e.created_at,a.verified_at)) then raise insufficient_privilege; end if;
 return sw_private.activate(p_entitlement);
end $$;
create function public.channel_access(p_user uuid,p_channel uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.entitlements e join sw_private.item_channels m on m.item_id=e.item_id
  join public.order_items i on i.id=e.item_id
  where e.user_id=p_user and m.channel_id=p_channel and e.status='active' and e.starts_at<=now()
  and (i.duration_unit='lifetime' or e.expires_at>now()))
$$;
create function public.log_operation(p_action text,p_resource text,p_id text)
returns void language sql security definer set search_path='' as $$
 insert into sw_private.audit_logs(action,resource,resource_id) values(p_action,p_resource,p_id)
$$;
create function public.payment_record(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('transaction',transaction_id,'minor',amount_minor,'currency',currency,'state',state,
   'gateway',gateway,'reconciledAt',reconciled_at) from sw_private.payments where order_id=p_order order by created_at desc limit 1
$$;
create function public.coupon_quote(p_code text,p_currency text,p_minor bigint,p_user uuid) returns bigint
language sql stable security definer set search_path='' as $$
 select coalesce(fixed_minor,floor(p_minor::numeric*percent_bps/10000)::bigint) from sw_private.coupons c
 where active and code=p_code and currency=p_currency and (starts_at is null or starts_at<=now())
 and (ends_at is null or ends_at>now()) and (max_uses is null or
 (select count(*) from sw_private.coupon_redemptions where coupon_id=c.id)<max_uses)
 and not exists(select from sw_private.coupon_redemptions where coupon_id=c.id and user_id=p_user)
$$;
revoke execute on all functions in schema sw_private from public,anon,authenticated,service_role;
grant execute on function sw_private.staff(text[]) to authenticated;
grant execute on function sw_private.bundle_visible(text) to anon,authenticated;
do $$
declare f regprocedure;
begin
 foreach f in array array[
 'public.save_profile(text,text,text,boolean,boolean)'::regprocedure,
 'public.manage_mapping(text,uuid,boolean)'::regprocedure,
 'public.prepare_order(uuid,uuid,text,text,text,uuid)'::regprocedure,
 'public.record_capture(uuid,text,text,text,bigint,text)'::regprocedure,
 'public.activate_join(uuid,uuid,uuid)'::regprocedure,'public.channel_access(uuid,uuid)'::regprocedure,
 'public.log_operation(text,text,text)'::regprocedure,'public.payment_record(uuid)'::regprocedure,
 'public.coupon_quote(text,text,bigint,uuid)'::regprocedure]
 loop
  execute format('revoke execute on function %s from public,anon,authenticated,service_role',f);
  if f in ('public.save_profile(text,text,text,boolean,boolean)'::regprocedure,
            'public.manage_mapping(text,uuid,boolean)'::regprocedure) then
    execute format('grant execute on function %s to authenticated',f);
  else execute format('grant execute on function %s to service_role',f); end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
