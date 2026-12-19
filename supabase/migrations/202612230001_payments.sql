begin;
-- One checkout per immutable purchase. External requests never hold SQL locks.
-- A test capture must never become a production entitlement by switching keys.
create table sw_private.gateway_environment (
 singleton boolean primary key default true check(singleton),
 mode text not null unique check(mode in ('test','live'))
);
revoke all on sw_private.gateway_environment from public,anon,authenticated;
alter table sw_private.gateway_environment enable row level security;
create table sw_private.gateway_orders (
 order_id uuid primary key references public.orders, mode text not null references sw_private.gateway_environment(mode),
 gateway_id text unique, attempt text not null default 'creating', last_payment text, method text,
 verification text, last_check text, checked_at timestamptz, created_at timestamptz default now() not null
);
create table sw_private.gateway_events (
 mode text, event_id text, digest text not null, kind text not null, reference text not null,
 received_at timestamptz not null default now(), processed_at timestamptz,
 primary key(mode,event_id),unique(mode,digest)
);
create table sw_private.refund_requests (
 id uuid primary key, payment_id uuid references sw_private.payments not null,
 amount bigint not null check(amount>0), reason text not null, actor uuid references auth.users not null,
 gateway_id text unique, created_at timestamptz default now() not null
);
create unique index one_unresolved_request on sw_private.refund_requests(payment_id) where gateway_id is null;
alter table sw_private.gateway_orders enable row level security;
alter table sw_private.gateway_events enable row level security;
alter table sw_private.refund_requests enable row level security;
revoke all on sw_private.gateway_orders,sw_private.gateway_events,sw_private.refund_requests from public,anon,authenticated;
-- Retain existing audit/search, pagination, date ranges and CSV permissions.
drop view sw_private.a_payments;
create view sw_private.a_payments as
 select o.id,o.id order_id,o.email,o.story_title,o.plan_name,coalesce(p.method,g.method) method,
 coalesce(p.gateway,'razorpay') gateway,g.mode,g.gateway_id gateway_order_id,
 coalesce(p.transaction_id,g.last_payment) transaction_id,coalesce(p.amount_minor,0) amount_minor,o.currency,
 coalesce(p.state,g.attempt) state,o.fulfillment_status,o.refund,coalesce(p.created_at,g.created_at) created_at,
 p.created_at paid_at,g.checked_at reconciled_at,g.last_check reconciliation,g.verification,o.payment_status,
 coalesce((select sum(amount_minor) from sw_private.refunds where payment_id=p.id and state='processed'),0) refunded_minor,
 (select id from sw_private.refund_requests where payment_id=p.id and gateway_id is null) unresolved_request,
 (select amount from sw_private.refund_requests where payment_id=p.id and gateway_id is null) unresolved_amount,
 (select reason from sw_private.refund_requests where payment_id=p.id and gateway_id is null) unresolved_reason,
 (select count(*) from sw_private.refunds where payment_id=p.id) refund_version
 from sw_private.a_orders o left join sw_private.gateway_orders g on g.order_id=o.id
 left join sw_private.payments p on p.order_id=o.id
 where g.order_id is not null or p.id is not null;
revoke all on sw_private.a_payments from public,anon,authenticated;

-- Price the frozen offer groups once each, including the reserved coupon.
create function sw_private.check_total(o public.orders) returns void language plpgsql set search_path='' as $$
declare gross bigint; charge bigint; coupon bigint; valid boolean;
begin
 with lines as (select price_minor,terms->'offer' offer,(terms->>'coupon_discount')::bigint saving,
 (currency=o.currency and terms->>'policy'='web-v1' and (terms->>'coupon') is not distinct from o.coupon_code
 and price_minor=(terms->>'price')::bigint) ok from public.order_items where order_id=o.id),
 groups as (select sum(price_minor) regular,(offer->>'amount')::bigint amount,min(saving) lo,max(saving) hi,bool_and(ok) ok from lines group by offer)
 select sum(regular),sum(amount),min(lo),bool_and(ok and amount between 0 and regular) and min(lo)=max(hi)
 into gross,charge,coupon,valid from groups;
 if valid is not true or gross is distinct from o.subtotal_minor or charge-coupon is distinct from o.total_minor
 or coupon<0 or (coupon>0)<>(o.coupon_code is not null) or
 (o.coupon_code is not null and not exists(select from sw_private.coupon_redemptions where order_id=o.id and user_id=o.user_id))
 or o.total_minor<=0 or o.accepted_at is null then raise exception 'Invalid purchase snapshot';end if;
end $$;
revoke execute on function sw_private.check_total(public.orders) from public,anon,authenticated,service_role;

create function public.gateway_service(op text,env text,actor uuid,d jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 o public.orders; g sw_private.gateway_orders; p sw_private.payments; req sw_private.refund_requests;
 ev sw_private.gateway_events; rate int; fresh boolean:=false; x jsonb; refunded bigint; rid uuid;
begin
 if env is null or env not in ('test','live') or op is null then raise insufficient_privilege;end if;
 if op='receive' then
  insert into sw_private.gateway_events(mode,event_id,digest,kind,reference)
  values(env,d->>'event',d->>'digest',d->>'kind',d->>'reference') on conflict do nothing;
  select * into strict ev from sw_private.gateway_events where mode=env and digest=d->>'digest';
  return jsonb_build_object('done',ev.processed_at is not null);
 elsif op='finish' then
  update sw_private.gateway_events set processed_at=now() where mode=env and digest=d->>'digest';
  return '{}';
 end if;
 select * into strict o from public.orders where id=(d->>'id')::uuid for update;
 if op in ('start','customer','staff','request') then
  if actor is null or not exists(select from auth.users where id=actor and email_confirmed_at is not null
    and (banned_until is null or banned_until<=now())) then raise insufficient_privilege;end if;
  if op in ('staff','request') then
   if not exists(select from public.user_roles where user_id=actor and role in ('owner','administrator','finance')) then raise insufficient_privilege;end if;
   insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(actor,op,'payments',o.id::text);
  elsif o.user_id<>actor then raise insufficient_privilege;end if;
  insert into sw_private.checkout_limits as l(actor) values(actor::text||':gateway')
   on conflict on constraint checkout_limits_pkey do update set hits=case when l.window_start<now()-interval '1 minute' then 1 else l.hits+1 end,
   window_start=case when l.window_start<now()-interval '1 minute' then now() else l.window_start end returning hits into rate;
  if rate>24 then return '{"limited":true}';end if;
 end if;
 select * into g from sw_private.gateway_orders where order_id=o.id for update;
 if op='start' and g.order_id is null then
  if o.status<>'pending' or o.expires_at is null or o.expires_at<=clock_timestamp() then raise insufficient_privilege;end if;
  perform sw_private.check_total(o);
  insert into sw_private.gateway_environment(mode) values(env) on conflict do nothing;
  insert into sw_private.gateway_orders(order_id,mode) values(o.id,env) returning * into g;
  update public.orders set status='payment_processing' where id=o.id returning * into o;
  fresh:=true;
 end if;
 if g.mode is distinct from env then raise insufficient_privilege;end if;
 if op='rejected' and g.gateway_id is null then
  update sw_private.gateway_orders set attempt='failed',last_check='creation rejected',checked_at=now() where order_id=o.id;
  return '{}';
 end if;
 if op='start' and g.gateway_id is null and g.attempt='failed' then
  perform sw_private.check_total(o);
  update sw_private.gateway_orders set attempt='creating' where order_id=o.id;
  fresh:=true;
 end if;
 if op='start' and o.status<>'payment_processing' then raise insufficient_privilege;end if;
 if op='bind' then
  update sw_private.gateway_orders set gateway_id=d->>'gateway',attempt='created'
  where order_id=o.id and gateway_id is null;
  select * into g from sw_private.gateway_orders where order_id=o.id;
  if g.gateway_id is distinct from d->>'gateway' then raise insufficient_privilege;end if;
 elsif op='observe' then
  if g.gateway_id is null or g.gateway_id is distinct from d->>'gateway' or o.total_minor is distinct from (d->>'amount')::bigint
   or o.currency is distinct from d->>'currency' then raise exception 'Gateway mismatch';end if;
  if d->>'state'='captured' then
   perform sw_private.check_total(o);
   perform public.record_capture(o.id,'razorpay',d->>'payment','capture:'||(d->>'payment'),o.total_minor,o.currency);
   update sw_private.payments set gateway_order_id=g.gateway_id,method=d->>'method',reconciled_at=now()
    where order_id=o.id and transaction_id=d->>'payment' returning * into strict p;
   update sw_private.gateway_orders set verification=coalesce(verification,d->>'source'),attempt='captured',
    last_payment=p.transaction_id,method=p.method,checked_at=now(),last_check='verified via '||(d->>'source') where order_id=o.id;
   for x in select value from jsonb_array_elements(d->'refunds') loop
    insert into sw_private.refunds(payment_id,gateway_refund_id,amount_minor,state)
     values(p.id,x->>'id',(x->>'amount')::bigint,x->>'status')
     on conflict(gateway_refund_id) do update set state=case when sw_private.refunds.state='processed' then 'processed' else excluded.state end
     where sw_private.refunds.payment_id=excluded.payment_id and sw_private.refunds.amount_minor=excluded.amount_minor;
    if not found then raise exception 'Invalid refund';end if;
    update sw_private.refund_requests set gateway_id=x->>'id' where id::text=x->>'receipt'
      and payment_id=p.id and amount=(x->>'amount')::bigint and gateway_id is null;
   end loop;
   select coalesce(sum(amount_minor),0) into refunded from sw_private.refunds where payment_id=p.id and state='processed';
   if refunded>o.total_minor then raise exception 'Excess refund';end if;
   if refunded>0 and o.status<>'refunded' then
    update sw_private.payments set state=case when refunded=o.total_minor then 'refunded' else 'partially_refunded' end where id=p.id;
    update public.orders set status=case when refunded=o.total_minor then 'refunded' else 'partially_refunded' end,
      fulfillment_status=case when refunded=o.total_minor then 'cancelled' else fulfillment_status end where id=o.id;
    if refunded=o.total_minor then
     update public.entitlements set status='revoked' where item_id in(select id from public.order_items where order_id=o.id);
     update sw_private.fulfillment_jobs j set state='done',locked_until=null from public.entitlements e join public.order_items i on i.id=e.item_id
      where i.order_id=o.id and j.entitlement_id=e.id and j.kind='grant';
     insert into sw_private.fulfillment_jobs(entitlement_id,kind)
      select e.id,'recheck' from public.entitlements e join public.order_items i on i.id=e.item_id where i.order_id=o.id
      on conflict(entitlement_id,kind) do update set state='queued',run_at=now(),locked_until=null;
    end if;
   end if;
  elsif o.status='payment_processing' and d->>'state' in ('created','authorized','failed') then
   update sw_private.gateway_orders set attempt=d->>'state',last_payment=d->>'payment',method=d->>'method',checked_at=now(),last_check='checked via '||(d->>'source')
    where order_id=o.id and attempt<>'captured' and (attempt<>'authorized' or d->>'state'<>'created');
  end if;
 elsif op='request' then
  select * into strict p from sw_private.payments where order_id=o.id and gateway='razorpay' and state in ('captured','partially_refunded') for update;
  rid:=(d->>'request')::uuid;
  select * into req from sw_private.refund_requests where payment_id=p.id and id=rid and gateway_id is null;
  if req.id is null then
   if (d->>'version')::int is distinct from (select count(*) from sw_private.refunds where payment_id=p.id)
    or exists(select from sw_private.refunds where payment_id=p.id and state='pending')
    or (d->>'amount')::bigint>p.amount_minor-(select coalesce(sum(amount_minor),0) from sw_private.refunds where payment_id=p.id and state='processed')
    or length(trim(d->>'reason')) not between 4 and 240 then raise exception 'Refund unavailable';end if;
   insert into sw_private.refund_requests values(rid,p.id,(d->>'amount')::bigint,trim(d->>'reason'),actor,null,now()) returning * into req;
  end if;
  return jsonb_build_object('request',req.id,'amount',req.amount,'payment',p.transaction_id);
 elsif op not in ('start','customer','staff','hook') then raise insufficient_privilege;end if;
 return jsonb_build_object('id',o.id,'amount',o.total_minor,'currency',o.currency,'gateway',g.gateway_id,'fresh',fresh,'attempt',g.attempt);
end $$;
revoke execute on function public.gateway_service(text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.gateway_service(text,text,uuid,jsonb) to service_role;

create function public.payment_summary(oid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('attempt',g.attempt,'mode',g.mode,'paid',p.created_at,'reference',p.transaction_id,
 'refunded',(select coalesce(sum(amount_minor),0) from sw_private.refunds where payment_id=p.id and state='processed'),
 'pending',exists(select from sw_private.refunds where payment_id=p.id and state='pending'))
 from public.orders o join sw_private.gateway_orders g on g.order_id=o.id left join sw_private.payments p on p.order_id=o.id
 where o.id=oid and o.user_id=auth.uid()
$$;
revoke execute on function public.payment_summary(uuid) from public,anon,service_role;
grant execute on function public.payment_summary(uuid) to authenticated;
commit;
