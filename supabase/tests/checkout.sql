begin;
do $$
declare u uuid; v uuid; r jsonb; guest uuid; q jsonb; oid uuid; args jsonb; a uuid; b uuid; c uuid;
begin
 select id into u from auth.users where email_confirmed_at is not null limit 1;
 select id into v from auth.users where id<>u limit 1;
 insert into public.user_roles(user_id,role) values(u,'owner') on conflict(user_id) do update set role='owner';
 perform set_config('request.jwt.claims',json_build_object('sub',u)::text,true);
 if jsonb_array_length(public.package_plans('fantasy','day',30,'INR')->'plans') is distinct from 3
 or jsonb_array_length(public.package_plans(null,'day',30,'INR')->'plans') is distinct from 13 then raise exception 'Package expansion';end if;
 perform public.admin_save('offers','{"code":"STAFF7","currency":"INR","percent_bps":10000,"cap_minor":100,"first_purchase":true,"active":true}');
 if not exists(select from sw_private.coupons where code='STAFF7' and first_purchase and cap_minor=100) then raise exception 'Coupon settings';end if;
 insert into sw_private.coupons(code,currency,percent_bps,active,plan_id,cap_minor,first_purchase) values('FIRST','INR',5000,true,'emperor-month',1200,true);
 insert into sw_private.coupons(code,currency,percent_bps,active,per_customer) values('GIFT','INR',10000,true,1);
 r:=public.cart_service(null,null,'add','{"entry":{"kind":"plan","id":"emperor-month"}}','ip');
 guest:=(r->>'guest')::uuid;
 if (r#>>'{quote,total}')::int is distinct from 13000 then raise exception 'Guest pricing %',r;end if;
 r:=public.cart_service(u,null,'add','{"entry":{"kind":"plan","id":"garud-month"}}','ip');
 r:=public.cart_service(u,guest,'read','{}','ip');
 if jsonb_array_length(r#>'{quote,groups}')<>2 then raise exception 'Merge failed %',r;end if;
 r:=public.cart_service(u,null,'add','{"entry":{"kind":"bundle","id":"legends"}}','ip');
 if r->>'rejected'<>'true' then raise exception 'Overlapping bundle';end if;
 r:=public.cart_service(u,null,'coupon',jsonb_build_object('revision',r#>>'{quote,revision}','code','NOPE'),'ip');
 if r->>'rejected'<>'true' then raise exception 'Bad coupon';end if;
 q:=public.cart_service(u,null,'coupon',jsonb_build_object('revision',r#>>'{quote,revision}','code','FIRST'),'ip')->'quote';
 if (q->>'discount')::int is distinct from 1200 then raise exception 'Coupon %',q;end if;
 args:=jsonb_build_object('revision',q->>'revision','review',q->>'review','accepted',true,'total',0);
 update public.access_plans set selling_minor=12000 where id='emperor-month';
 if public.cart_service(u,null,'place',args,'ip')->>'rejected' is distinct from 'true' then raise exception 'Stale checkout';end if;
 update public.access_plans set ends_at=now() where id='emperor-month';
 if public.cart_service(u,null,'read','{}','ip')#>>'{quote,error}' is null then raise exception 'Expired plan';end if;
 update public.access_plans set ends_at=null where id='emperor-month';
 update public.stories set visibility='archived' where id='emperor';
 if public.cart_service(u,null,'read','{}','ip')#>>'{quote,error}' is null then raise exception 'Archived story';end if;
 update public.stories set visibility='published' where id='emperor';
 q:=public.cart_service(u,null,'read','{}','ip')->'quote';
 args:=args||jsonb_build_object('review',q->>'review');
 oid:=(public.cart_service(u,null,'place',args,'ip')->>'order')::uuid;
 if oid is null or (select count(*) from public.order_items where order_id=oid)<>2 or
 (select total_minor from public.orders where id=oid)<>(q->>'total')::bigint or
 (public.cart_service(u,null,'place',args,'ip')->>'order')::uuid<>oid then raise exception 'Invalid payment or replay';end if;
 if public.cart_service(v,null,'cancel',jsonb_build_object('order',oid),'ip')->>'failure' is null then raise exception 'Someone else cancelled';end if;
 perform public.cart_service(u,null,'cancel',jsonb_build_object('order',oid),'ip');
 if exists(select from sw_private.coupon_redemptions where order_id=oid) then raise exception 'Coupon not released';end if;
 update public.access_plans set selling_minor=13000 where id='emperor-month';
 q:=public.cart_service(u,null,'add','{"entry":{"kind":"bundle","id":"legends"}}','ip')->'quote';
 if (q->>'total')::bigint is distinct from 16900 then raise exception 'Bad bundle %',q;end if;
 q:=public.cart_service(u,null,'coupon',jsonb_build_object('revision',q->>'revision','code','GIFT'),'ip')->'quote';
 oid:=(public.cart_service(u,null,'place',jsonb_build_object('revision',q->>'revision','review',q->>'review','accepted',true),'ip')->>'order')::uuid;
 if not exists(select from public.orders where id=oid and status='free' and total_minor=0) or
 (select count(*) from public.entitlements where user_id=u and status='pending')<>2 or exists(select from sw_private.payments where order_id=oid) then raise exception 'Improper free flow';end if;
 select e.id into a from public.entitlements e join public.order_items i on i.id=e.item_id where i.story_id='emperor' and i.order_id=oid;
 perform sw_private.activate(a);
 update public.access_plans set renewal_minor=9000 where id='emperor-quarter';
 q:=public.cart_service(u,null,'renew',jsonb_build_object('renewal',a),'ip')->'quote';
 q:=public.cart_service(u,null,'change',jsonb_build_object('revision',q->>'revision','index',0,'plan','emperor-quarter'),'ip')->'quote';
 if (q->>'total')::int is distinct from 9000 then raise exception 'Renewal %',q;end if;
 b:=(public.cart_service(u,null,'place',jsonb_build_object('revision',q->>'revision','review',q->>'review','accepted',true),'ip')->>'order')::uuid;
 perform public.record_capture(b,'test','renew7','ev7',9000,'INR');
 if (select starts_at from public.entitlements where renews_id=a) is distinct from (select expires_at from public.entitlements where id=a) then raise exception 'Unused time lost';end if;
 update public.entitlements set starts_at=now()-interval '100 days',expires_at=now()-interval '1 day',status='expired'
 where id=a or renews_id=a;
 q:=public.cart_service(u,null,'renew',jsonb_build_object('renewal',a),'ip')->'quote';
 if public.cart_service(u,null,'coupon',jsonb_build_object('revision',q->>'revision','code','FIRST'),'ip')->>'rejected' is distinct from 'true' then raise exception 'First purchase reused';end if;
 c:=(public.cart_service(u,null,'place',jsonb_build_object('revision',q->>'revision','review',q->>'review','accepted',true),'ip')->>'order')::uuid;
 insert into public.telegram_accounts(user_id,telegram_user_id) values(u,9876543210);
 if public.lifecycle_worker('may_remove',jsonb_build_object('tid',9876543210,'chat',(select chat_id from sw_private.telegram_channels where story_id='emperor' limit 1)))<>'true' then raise exception 'Expired access retained';end if;
 perform public.record_capture(c,'test','expired7','reactivate7',13000,'INR');
 if public.lifecycle_worker('may_remove',jsonb_build_object('tid',9876543210,'chat',(select chat_id from sw_private.telegram_channels where story_id='emperor' limit 1)))<>'false' then raise exception 'Renewal did not stop removal';end if;
 if (select count(*) from sw_private.notification_jobs where kind='restored' and medium='website')<>1 then raise exception 'Restoration notice';end if;
 if not exists(select from public.entitlements e join public.order_items i on i.id=e.item_id where i.order_id=c and e.starts_at=now() and e.status='active') then raise exception 'Expired renewal';end if;
 update public.access_plans set selling_minor=0 where id='garud-month';
 q:=public.cart_service(v,null,'add','{"entry":{"kind":"plan","id":"garud-month"}}','ip')->'quote';
 c:=(public.cart_service(v,null,'place',jsonb_build_object('revision',q->>'revision','review',q->>'review','accepted',true),'ip')->>'order')::uuid;
 if not exists(select from public.orders where id=c and total_minor=0 and status='free') then raise exception 'Free plan';end if;
 perform set_config('request.jwt.claims',json_build_object('sub',v)::text,true);
 perform set_config('test.other_order',b::text,true);
end $$;
set local role authenticated;
do $$ begin
 if exists(select from public.orders where id=current_setting('test.other_order')::uuid) then raise exception 'Order leak';end if;
 begin perform public.cart_service(auth.uid(),null,'place','{}','x');raise exception 'Direct client checkout';exception when insufficient_privilege then null;end;
end $$;
rollback;
