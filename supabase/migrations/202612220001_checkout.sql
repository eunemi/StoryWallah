begin;
alter table public.access_plans drop constraint access_plans_selling_minor_check,drop constraint access_plans_renewal_minor_check;
alter table public.bundles drop constraint bundles_selling_minor_check;
alter table sw_private.coupons drop constraint coupons_percent_bps_check,
 add check(percent_bps between 1 and 10000),add cap_minor public.minor_amount check(cap_minor>0),add first_purchase boolean not null default false;
alter table public.orders drop constraint orders_total_minor_check,drop constraint orders_status_check;
-- Find the original paid-state equivalence without relying on generated constraint numbers.
do $$ declare ck text;begin
 select conname into strict ck from pg_constraint where conrelid='public.orders'::regclass and contype='c'
 and pg_get_constraintdef(oid) like '%paid_minor%' and pg_get_constraintdef(oid) like '%status%';
 execute format('alter table public.orders drop constraint %I',ck);
end $$;
alter table public.orders add check(
 (total_minor=0 and status='free' and paid_minor=0) or
 (total_minor>0 and status in ('pending','payment_processing','paid','failed','cancelled','partially_refunded','refunded')
 and ((status in ('paid','partially_refunded','refunded'))=(paid_minor=total_minor)))),
 add expires_at timestamptz,add accepted_at timestamptz,add coupon_code text,add review_id text;
create trigger freeze_acceptance before update of expires_at,accepted_at,coupon_code,review_id on public.orders for each row execute function sw_private.immutable();
create index checkout_expiry on public.orders(expires_at) where status='pending';
create table sw_private.carts(
 id uuid primary key default gen_random_uuid(),customer uuid unique references auth.users on delete cascade,
 entries jsonb not null default '[]' check(jsonb_typeof(entries)='array' and jsonb_array_length(entries)<=30),
 code text, revision uuid not null default gen_random_uuid(),updated_at timestamptz not null default now());
create index guest_expiry on sw_private.carts(updated_at) where customer is null;
create table sw_private.checkout_limits(actor text primary key,window_start timestamptz not null default now(),hits int not null default 1);
alter table sw_private.carts enable row level security;
alter table sw_private.checkout_limits enable row level security;
revoke all on sw_private.carts,sw_private.checkout_limits from public,anon,authenticated,service_role;

-- Extend the audited editor without granting the browser direct coupon access.
create or replace view sw_private.a_offers as select c.id,c.code,c.currency,c.fixed_minor,c.percent_bps,c.starts_at,c.ends_at,c.max_uses,c.active,c.created_at,
 c.per_customer,c.minimum_minor,c.story_id,c.plan_id,c.campaign,(select count(*) from sw_private.coupon_redemptions where coupon_id=c.id) uses,c.cap_minor,c.first_purchase from sw_private.coupons c;
alter function public.admin_save(text,jsonb,text) rename to save_v6;
revoke execute on function public.save_v6(text,jsonb,text) from public,anon,authenticated,service_role;
create function public.admin_save(section text,payload jsonb,action_name text default 'save') returns text
language plpgsql security definer set search_path='' as $$
declare k text;
begin
 k:=public.save_v6(section,payload,action_name);
 if section='offers' then
  update sw_private.coupons set cap_minor=case when payload?'cap_minor' then (payload->>'cap_minor')::bigint else cap_minor end,
   first_purchase=coalesce((payload->>'first_purchase')::boolean,first_purchase) where id=k::uuid;
 end if;
 return k;
end $$;
revoke all on function public.admin_save(text,jsonb,text) from public,anon,service_role;
grant execute on function public.admin_save(text,jsonb,text) to authenticated;

-- Releases on terminal failure. Pending reservations become ineligible for capture after their deadline.
create function sw_private.release_coupon() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('cancelled','failed') then delete from sw_private.coupon_redemptions where order_id=new.id;end if;
 return new;
end $$;
create trigger release_discount after update of status on public.orders for each row execute function sw_private.release_coupon();
create function sw_private.block_late_capture() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='pending' and old.expires_at<=clock_timestamp() and new.status in ('paid','payment_processing') then raise exception 'Order expired';end if;
 return new;
end $$;
create trigger pending_deadline before update of status on public.orders for each row execute function sw_private.block_late_capture();

-- Lock the coupon before counting reservations. The deferred check also guards older trusted callers.
create or replace function sw_private.check_coupon() returns trigger language plpgsql security definer set search_path='' as $$
declare c sw_private.coupons;
begin
 if not exists(select from sw_private.coupon_redemptions where order_id=new.order_id) then return null;end if;
 select * into strict c from sw_private.coupons where id=new.coupon_id for update;
 if (select count(*) from sw_private.coupon_redemptions where coupon_id=c.id and user_id=new.user_id)>c.per_customer
 or (select count(*) from sw_private.coupon_redemptions where coupon_id=c.id)>c.max_uses
 or (select subtotal_minor from public.orders where id=new.order_id)<c.minimum_minor
 or not exists(select from public.order_items where order_id=new.order_id and (c.plan_id is null or plan_id=c.plan_id) and (c.story_id is null or story_id=c.story_id))
 then raise exception 'Coupon not eligible';end if;
 return null;
end $$;

-- A cart contains only IDs. Prices and the review fingerprint always come from locked catalog rows.
create function sw_private.quote_cart(who uuid,entries jsonb,code_in text,for_checkout boolean default false)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 entry jsonb; lines jsonb:='[]'; groups jsonb:='[]'; opts jsonb; p public.access_plans; s public.stories; b public.bundles;
 c sw_private.coupons; prior public.entitlements; olditem public.order_items; renewal uuid; current_end timestamptz;
 unit text; seen text[]:='{}'; ids text[]; original bigint:=0; subtotal bigint:=0; bundled bigint:=0; saving bigint:=0;
 regular bigint; price bigint; charge bigint; eligible bigint:=0; scoped bigint; channels jsonb; chan_version text;
 error_text text; coupon_error text; result jsonb; linked boolean; found_count int;
begin
 if for_checkout then
  perform 1 from public.bundles where id in(select x->>'id' from jsonb_array_elements(entries)x where x->>'kind'='bundle') order by id for update;
  perform 1 from public.bundle_items where bundle_id in(select x->>'id' from jsonb_array_elements(entries)x where x->>'kind'='bundle') order by plan_id for share;
  perform 1 from public.access_plans where id in(select x->>'id' from jsonb_array_elements(entries)x where x->>'kind'='plan'
    union select plan_id from public.bundle_items where bundle_id in(select x->>'id' from jsonb_array_elements(entries)x where x->>'kind'='bundle')) order by id for update;
 end if;
 if code_in is not null then
  select * into c from sw_private.coupons where code=code_in for update;
 end if;
 for entry in select value from jsonb_array_elements(entries) loop
  b:=null; regular:=0;scoped:=0;lines:='[]';renewal:=(entry->>'renewal')::uuid;
  if entry->>'kind'='bundle' then
   select * into b from public.bundles where id=entry->>'id' and active and coalesce(starts_at,now())<=now() and (ends_at is null or ends_at>now());
   select array_agg(plan_id order by position,plan_id) into ids from public.bundle_items where bundle_id=b.id;
   if coalesce(cardinality(ids),0)<2 or renewal is not null then error_text:='An offer is no longer available.';end if;
  else ids:=array[entry->>'id'];end if;
  found_count:=0;
  for p in select * from public.access_plans where id=any(ids) and active and coalesce(starts_at,now())<=now() and (ends_at is null or ends_at>now()) order by array_position(ids,id::text) loop
   select * into s from public.stories where id=p.story_id and visibility='published' and coalesce(publish_at,now())<=now() for share;
   if not found then continue;end if;
   found_count:=found_count+1;
   if s.id=any(seen) then error_text:='This story is already included. Change its plan in your cart.';end if;
   seen:=array_append(seen,s.id);
   if cardinality(seen)>100 then raise exception 'Cart too large';end if;
   unit:=coalesce(unit,p.currency);
   if unit<>p.currency then error_text:='Check out one currency at a time.';end if;
   current_end:=null;prior:=null;olditem:=null;
   if renewal is not null then
    select * into prior from public.entitlements where id=renewal and user_id=who and status in ('active','expired') for share;
    select * into olditem from public.order_items where id=prior.item_id and story_id=s.id and duration_unit<>'lifetime';
    if olditem.id is null or p.first_episode>olditem.first_episode or p.last_episode<olditem.last_episode then error_text:='Choose a renewal covering your existing episodes.';end if;
    select max(e.expires_at) into current_end from public.entitlements e join public.order_items i on i.id=e.item_id
      where i.story_id=s.id and e.user_id=who and e.status='active';
   end if;
   if exists(select from public.library_access l where l.user_id=who and l.story_id=s.id and
      (l.status in ('scheduled','awaiting_activation') or (l.status='active' and (renewal is null or l.lifetime or l.id<>renewal)))) then
      error_text:='Access already exists. Review your library before renewing.';end if;
   if exists(select from public.orders o join public.order_items i on i.order_id=o.id where o.user_id=who and i.story_id=s.id
    and (o.status='payment_processing' or (o.status='pending' and (o.expires_at is null or o.expires_at>now())))) then
    error_text:='An order is already pending for this story. Check your orders.';end if;
   price:=case when renewal is null then p.selling_minor else coalesce(p.renewal_minor,p.selling_minor) end;
   regular:=regular+price;original:=original+greatest(price,p.selling_minor,p.original_minor);
   if (c.plan_id is null or c.plan_id=p.id) and (c.story_id is null or c.story_id=s.id) then scoped:=scoped+price;end if;
   if for_checkout then
    perform 1 from sw_private.plan_channel_mappings m join sw_private.telegram_channels t on t.id=m.channel_id where m.plan_id=p.id for share of m,t;
   end if;
   select jsonb_agg(jsonb_build_array(t.first_episode,t.last_episode) order by t.first_episode,t.last_episode),md5(string_agg(t.id::text||t.enabled::text,',' order by t.id))
    into channels,chan_version from sw_private.plan_channel_mappings m join sw_private.telegram_channels t on t.id=m.channel_id where m.plan_id=p.id;
   select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'price',case when renewal is null then a.selling_minor else coalesce(a.renewal_minor,a.selling_minor) end,
    'first',a.first_episode,'last',a.last_episode,'unit',a.duration_unit,'count',a.duration_count) order by a.position,a.selling_minor,a.id) into opts
    from public.access_plans a where a.story_id=s.id and a.active and coalesce(a.starts_at,now())<=now() and (a.ends_at is null or a.ends_at>now())
    and (renewal is null or (a.first_episode<=olditem.first_episode and a.last_episode>=olditem.last_episode));
   lines:=lines||jsonb_build_object('story',s.id,'title',s.title,'slug',s.slug,'cover',(select path from public.story_media where story_id=s.id and kind='cover'),
    'plan',p.id,'name',p.name,'description',p.description,'price',price,'original',greatest(price,p.original_minor,p.selling_minor),'first',p.first_episode,'last',p.last_episode,
    'unit',p.duration_unit,'count',p.duration_count,'activation',p.activation,'window',p.window_hours,'channels',channels,'mapping',chan_version,
    'expiry',current_end,'previous',prior.expires_at,'options',case when b.id is null then opts end,'until',p.ends_at,'selling',p.selling_minor);
  end loop;
  if found_count=0 or found_count<>cardinality(ids) then error_text:='A story or plan is unavailable. Remove it to continue.';end if;
  charge:=coalesce(b.selling_minor,regular);
  if charge>regular then error_text:='This offer has changed. Remove it to continue.';end if;
  subtotal:=subtotal+regular;bundled:=bundled+regular-charge;
  eligible:=eligible+coalesce(floor(scoped::numeric*charge/nullif(regular,0))::bigint,0);
  groups:=groups||jsonb_build_object('entry',entry,'title',b.title,'type',b.offer_type,'until',b.ends_at,'amount',charge,'lines',lines);
 end loop;
 if original>9007199254740991 or subtotal>9007199254740991 then raise exception 'Cart total exceeds limit';end if;
 if code_in is not null then
  if c.id is null or not c.active or c.currency<>unit or c.starts_at>now() or c.ends_at<=now() or eligible=0 or eligible<c.minimum_minor
   or (select count(*) from sw_private.coupon_redemptions where coupon_id=c.id)>=c.max_uses
   or (select count(*) from sw_private.coupon_redemptions where coupon_id=c.id and user_id=who)>=c.per_customer
   or (c.first_purchase and exists(select from public.order_history where user_id=who and payment_status not in ('failed','cancelled')))
  then coupon_error:='This code is invalid, expired or ineligible for your selection.';
  else
   saving:=least(eligible,c.cap_minor,coalesce(c.fixed_minor,floor(eligible::numeric*c.percent_bps/10000)::bigint));
   if saving=0 then coupon_error:='This code gives no discount.';end if;
  end if;
 end if;
 select exists(select from public.telegram_accounts where user_id=who and verified_at is not null) into linked;
 result:=jsonb_build_object('groups',groups,'currency',coalesce(unit,'INR'),'original',original,'subtotal',subtotal,'bundleDiscount',bundled,
  'discount',saving,'total',subtotal-bundled-saving,'coupon',code_in,'couponError',coupon_error,'error',error_text,'linked',linked);
 return result;
end $$;

-- Free orders never enter the gateway path. Access remains pending until verified delivery.
create function sw_private.queue_free(oid uuid) returns void language plpgsql security definer set search_path='' as $$
declare i public.order_items; eid uuid;
begin
 if not exists(select from public.orders where id=oid and status='free' and total_minor=0) then raise insufficient_privilege; end if;
 for i in select * from public.order_items where order_id=oid loop
  insert into public.entitlements(user_id,item_id,renews_id,status) values(i.user_id,i.id,i.renewal_of,'pending') returning id into eid;
  insert into sw_private.fulfillment_jobs(entitlement_id,kind) values(eid,'grant');
  insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(i.user_id,'free_access_pending','entitlements',eid::text);
 end loop;
end $$;

create function sw_private.place_cart(cart sw_private.carts,q jsonb,review text) returns uuid language plpgsql security definer set search_path='' as $$
declare g jsonb; l jsonb; oid uuid; item uuid; total bigint:=(q->>'total')::bigint;
begin
 if cart.customer is null or cart.entries='[]' or q->>'error' is not null or q->>'couponError' is not null or total<0 then raise insufficient_privilege;end if;
 insert into public.orders(user_id,request_id,currency,subtotal_minor,discount_minor,total_minor,status,accepted_at,expires_at,coupon_code,review_id,bundle_id)
 values(cart.customer,cart.revision,q->>'currency',(q->>'subtotal')::bigint,(q->>'subtotal')::bigint-total,total,case when total=0 then 'free' else 'pending' end,
 now(),case when total>0 then now()+interval '30 minutes' end,cart.code,review,
 case when jsonb_array_length(cart.entries)=1 and cart.entries->0->>'kind'='bundle' then cart.entries->0->>'id' end) returning id into oid;
 for g in select value from jsonb_array_elements(q->'groups') loop
  for l in select value from jsonb_array_elements(g->'lines') loop
   insert into public.order_items(order_id,user_id,plan_id,story_id,currency,plan_name,story_title,first_episode,last_episode,
   duration_unit,duration_count,activation,window_hours,price_minor,terms,renewal_of)
   values(oid,cart.customer,l->>'plan',l->>'story',q->>'currency',l->>'name',l->>'title',(l->>'first')::int,(l->>'last')::int,
    l->>'unit',(l->>'count')::int,l->>'activation',(l->>'window')::int,(l->>'price')::bigint,
    (l-'options'-'mapping')||jsonb_build_object('offer',g-'lines','coupon',cart.code,'coupon_discount',q->'discount','policy','web-v1','future_stories',false),
    (g->'entry'->>'renewal')::uuid) returning id into item;
   insert into sw_private.item_channels(item_id,channel_id) select item,channel_id from sw_private.plan_channel_mappings where plan_id=l->>'plan';
  end loop;
 end loop;
 if cart.code is not null then
  insert into sw_private.coupon_redemptions(coupon_id,user_id,order_id) select id,cart.customer,oid from sw_private.coupons where code=cart.code;
 end if;
 insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(cart.customer,'checkout','orders',oid::text);
 if total=0 then perform sw_private.queue_free(oid);end if;
 update sw_private.carts set entries='[]',code=null,revision=gen_random_uuid(),updated_at=now() where id=cart.id;
 return oid;
end $$;

create function public.cart_service(who uuid,guest uuid,op text,args jsonb,actor_key text)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 cart sw_private.carts; oldcart sw_private.carts; candidate jsonb; e jsonb; q jsonb; signature text; prior public.orders; rate int;
 message text; changed boolean:=false; rejected boolean:=false; pos int; item jsonb:=args->'entry'; original_id text;
begin
 if op is null or op not in ('read','add','renew','change','remove','clear','coupon','place','cancel') or length(args::text)>2000 then raise insufficient_privilege;end if;
 if who is not null then
  perform 1 from auth.users where id=who and email_confirmed_at is not null and (banned_until is null or banned_until<=now()) for update;
  if not found then raise insufficient_privilege;end if;
 elsif op in ('place','cancel','renew') then raise insufficient_privilege;end if;
 if op='place' then
  select * into prior from public.orders where user_id=who and request_id=(args->>'revision')::uuid;
  if found then return jsonb_build_object('order',prior.id);end if;
 end if;
 if op<>'read' then
  insert into sw_private.checkout_limits as r(actor) values(coalesce(who::text,actor_key)||case when op='place' then ':order' else ':cart' end)
   on conflict(actor) do update set hits=case when r.window_start<now()-interval '1 minute' then 1 else r.hits+1 end,
   window_start=case when r.window_start<now()-interval '1 minute' then now() else r.window_start end returning hits into rate;
  if rate>(case when op='place' then 6 else 60 end) then return jsonb_build_object('failure','Too many requests. Try again in one minute.');end if;
 end if;
 update public.orders set status='cancelled',fulfillment_status='cancelled' where status='pending' and expires_at<=now();
 if op='cancel' then
  update public.orders set status='cancelled',fulfillment_status='cancelled' where id=(args->>'order')::uuid and user_id=who and status='pending';
  if not found then return jsonb_build_object('failure','Order is no longer pending.');end if;
  insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(who,'cancel','orders',args->>'order');
  return jsonb_build_object('order',args->>'order');
 end if;
 if guest is not null then
  select * into oldcart from sw_private.carts where id=guest and customer is null and updated_at>now()-interval '7 days' for update;
 end if;
 if who is not null then
  insert into sw_private.carts(customer) values(who) on conflict(customer) do nothing;
  select * into cart from sw_private.carts where customer=who for update;
  if oldcart.id is not null then
   for e in select value from jsonb_array_elements(oldcart.entries) loop
    candidate:=cart.entries||e;
    if jsonb_array_length(candidate)<=30 and sw_private.quote_cart(who,candidate,null)->>'error' is null then cart.entries:=candidate;
    else message:='Kept your saved selections. Conflicting or unavailable guest items were skipped.';end if;
   end loop;
   cart.code:=coalesce(cart.code,oldcart.code);
   delete from sw_private.carts where id=oldcart.id;
   changed:=true;
  end if;
 else
  cart:=oldcart;
  if cart.id is null then
   if op='read' then return jsonb_build_object('quote',sw_private.quote_cart(null,'[]',null));end if;
   delete from sw_private.carts where id in(select id from sw_private.carts where customer is null and updated_at<=now()-interval '7 days' limit 100 for update skip locked);
   insert into sw_private.carts default values returning * into cart;
  end if;
 end if;
 if op in ('change','remove','clear','coupon','place') and cart.revision is distinct from (args->>'revision')::uuid then
  return jsonb_build_object('failure','Cart changed. Refresh and review your selections.');
 end if;
 candidate:=cart.entries;
 if op='renew' then
  select i.plan_id into original_id from public.entitlements a join public.order_items i on i.id=a.item_id where a.user_id=who and a.id=(args->>'renewal')::uuid;
  if original_id is null then return jsonb_build_object('failure','Only purchased plans can be renewed.');end if;
  select p.id into original_id from public.access_plans p join public.order_items i on i.story_id=p.story_id join public.entitlements a on a.item_id=i.id
   where a.id=(args->>'renewal')::uuid and p.active and p.first_episode<=i.first_episode and p.last_episode>=i.last_episode
    and coalesce(p.starts_at,now())<=now() and (p.ends_at is null or p.ends_at>now())
   order by (p.id=i.plan_id) desc,p.position,p.selling_minor limit 1;
  if original_id is null then return jsonb_build_object('failure','No compatible renewal is available.');end if;
  item:=jsonb_build_object('kind','plan','id',original_id,'renewal',args->>'renewal');
 end if;
 if op in ('add','renew') then
  if jsonb_array_length(candidate)>=30 then return jsonb_build_object('failure','Your cart is full.');end if;
  candidate:=candidate||item;
 elsif op in ('remove','change') then
  pos:=(args->>'index')::int;
  if pos is null or pos<0 or pos>=jsonb_array_length(candidate) then raise insufficient_privilege;end if;
  if op='change' then
   if candidate->pos->>'kind'<>'plan' or not exists(select from public.access_plans a join public.access_plans b on a.story_id=b.story_id where a.id=candidate->pos->>'id' and b.id=args->>'plan') then raise insufficient_privilege;end if;
   candidate:=jsonb_set(candidate,array[pos::text,'id'],args->'plan');
  else candidate:=candidate-pos;end if;
 elsif op='clear' then candidate:='[]';
 elsif op='coupon' then cart.code:=nullif(args->>'code','');end if;
 if candidate='[]' then cart.code:=null;end if;
 q:=sw_private.quote_cart(who,candidate,cart.code,op='place');
 if (op in ('add','renew','change') and q->>'error' is not null) or (op='coupon' and q->>'couponError' is not null) then
  message:=coalesce(q->>'couponError',q->>'error');rejected:=true;
  candidate:=cart.entries;select code into cart.code from sw_private.carts where id=cart.id;
  if changed then candidate:=cart.entries;update sw_private.carts set entries=candidate where id=cart.id;end if;
  q:=sw_private.quote_cart(who,candidate,cart.code);
 end if;
 if changed or op not in ('place','read') and not rejected then
  update sw_private.carts set entries=candidate,code=cart.code,revision=gen_random_uuid(),updated_at=now() where id=cart.id returning * into cart;
 end if;
 signature:=md5(q::text||cart.revision::text);
 if op='place' then
  if args->>'accepted' is distinct from 'true' or signature is distinct from args->>'review' or q->>'error' is not null or q->>'couponError' is not null or candidate='[]' then
   message:='Prices, availability or terms changed. Review the cart again.';rejected:=true;
  else return jsonb_build_object('order',sw_private.place_cart(cart,q,signature));end if;
 end if;
 return jsonb_build_object('quote',q||jsonb_build_object('review',signature,'revision',cart.revision),'guest',case when who is null then cart.id end,'notice',message,'rejected',rejected);
end $$;
revoke all on function public.cart_service(uuid,uuid,text,jsonb,text),sw_private.place_cart(sw_private.carts,jsonb,text),sw_private.queue_free(uuid),sw_private.quote_cart(uuid,jsonb,text,boolean),sw_private.release_coupon(),sw_private.block_late_capture() from public,anon,authenticated,service_role;
grant execute on function public.cart_service(uuid,uuid,text,jsonb,text) to service_role;

create or replace function sw_private.activate(eid uuid) returns boolean language plpgsql security definer set search_path='' as $$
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
 perform pg_advisory_xact_lock(hashtextextended(e.user_id::text||i.story_id,1));
 if e.renews_id is not null then
   select greatest(now(),max(prev.expires_at)) into start_time from public.entitlements prev
    join public.order_items pi on pi.id=prev.item_id
    where prev.user_id=e.user_id and pi.story_id=i.story_id and prev.status='active';
 end if;
 finish:=sw_private.ends_at(start_time,i.duration_unit,i.duration_count);
 update public.entitlements set status='active',starts_at=start_time,expires_at=finish where id=eid;
 insert into sw_private.access_events(entitlement_id,event_key,kind) values(eid,'activate:'||eid,'activated');
 if finish is not null then insert into sw_private.fulfillment_jobs(entitlement_id,kind,run_at)
  values(eid,'recheck',finish) on conflict(entitlement_id,kind) do update set run_at=excluded.run_at,state='queued'; end if;
 return true;
end $$;

create or replace function public.channel_access(p_user uuid,p_channel uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.entitlements e join sw_private.item_channels m on m.item_id=e.item_id
  join public.order_items i on i.id=e.item_id
  join public.telegram_accounts a on a.user_id=e.user_id
  join sw_private.telegram_channels c on c.id=m.channel_id and c.enabled and c.permissions_verified_at is not null
  where e.user_id=p_user and m.channel_id=p_channel and e.status='active' and e.starts_at<=now()
  and (i.duration_unit='lifetime' or e.expires_at>now()))
$$;
-- Build a fixed plan list for staff review. Later catalog additions cannot alter an order.
create function public.package_plans(category text,unit text,n int,cur text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare plans text[]; missing int;
begin
 if not sw_private.allowed('bundles') then raise insufficient_privilege;end if;
 select array_agg(p.id order by s.title,s.id),count(*) filter(where p.id is null) into plans,missing
 from public.stories s left join lateral (
  select a.id from public.access_plans a where a.story_id=s.id and a.currency=cur and a.active
   and a.duration_unit=unit and a.duration_count is not distinct from n and a.first_episode=1 and a.last_episode=s.episodes
   and coalesce(a.starts_at,now())<=now() and (a.ends_at is null or a.ends_at>now())
  order by a.position,a.selling_minor,a.id limit 1
 )p on true where s.visibility='published' and coalesce(s.publish_at,now())<=now()
 and (category is null or exists(select from public.story_categories sc join public.categories c on c.id=sc.category_id
 where sc.story_id=s.id and c.active and (c.id=category or lower(c.name)=lower(category))));
 if missing>0 then return jsonb_build_object('error',missing||' stories need a matching full-range plan.');end if;
 if coalesce(cardinality(plans),0) not between 2 and 30 then return jsonb_build_object('error','Select a collection with 2–30 published stories.');end if;
 return jsonb_build_object('plans',plans);
end $$;
revoke all on function public.package_plans(text,text,int,text) from public,anon,service_role;
grant execute on function public.package_plans(text,text,int,text) to authenticated;

-- Browse beyond the six featured offers without exposing channel records.
create function public.shop_offers(page_no int) returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(o),'[]') from (
 select b.id,b.title,b.offer_type,b.selling_minor,b.currency,b.ends_at,
 jsonb_agg(jsonb_build_object('title',s.title,'plan',p.name,'first',p.first_episode,'last',p.last_episode,'unit',p.duration_unit,'count',p.duration_count) order by i.position,p.id) items
 from public.bundles b join public.bundle_items i on i.bundle_id=b.id join public.access_plans p on p.id=i.plan_id
 join public.stories s on s.id=p.story_id group by b.id having sum(p.selling_minor)>=b.selling_minor
 order by b.created_at desc,b.id limit 13 offset 12*greatest(0,least(page_no-1,10000)))o
$$;
grant execute on function public.shop_offers(int) to anon,authenticated;

notify pgrst,'reload schema';
commit;
