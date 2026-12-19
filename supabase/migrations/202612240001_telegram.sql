begin;
alter table sw_private.telegram_link_tokens add challenge uuid not null default gen_random_uuid() unique,
 add browser_digest text, add candidate bigint,add label text,add finished boolean not null default false;
alter table public.telegram_accounts add disconnecting boolean not null default false;
alter table sw_private.telegram_invites add recipient bigint,add entitlement_id uuid references public.entitlements,
 add invalidated_at timestamptz,add sent_at timestamptz;
create index tg_delivery on sw_private.telegram_invites(entitlement_id,channel_id,expires_at);
alter table sw_private.fulfillment_jobs add lease uuid, add last_error text;
create or replace view sw_private.a_jobs as select j.id,j.entitlement_id,j.kind,j.state,j.attempts,j.run_at,j.locked_until,j.updated_at,
 (select string_agg(to_char(created_at at time zone 'UTC','YYYY-MM-DD HH24:MI:SS')||' UTC · '||action,' / ' order by created_at desc)
 from sw_private.audit_logs where resource='fulfillment_jobs' and resource_id=j.id::text) retry_history,j.last_error
 from sw_private.fulfillment_jobs j;
create table sw_private.telegram_updates(update_id bigint primary key,lease uuid not null,claimed_at timestamptz default now(),done boolean default false);
create table sw_private.telegram_removals(
 user_id uuid references public.telegram_accounts on delete cascade, channel_id uuid references sw_private.telegram_channels,
 recipient bigint not null,primary key(user_id,channel_id),due timestamptz default now(),lease uuid);
alter table sw_private.telegram_updates enable row level security;
alter table sw_private.telegram_removals enable row level security;
revoke all on sw_private.telegram_updates,sw_private.telegram_removals from public,anon,authenticated,service_role;
create or replace view sw_private.a_telegram as select id,story_id,chat_id::text,first_episode,last_episode,permissions_verified_at,enabled,created_at,updated_at,
 (select count(*) from sw_private.channel_memberships where channel_id=c.id and status='joined') joined,
 (select count(distinct j.id) from sw_private.fulfillment_jobs j join public.entitlements e on e.id=j.entitlement_id
 join sw_private.item_channels m on m.item_id=e.item_id where m.channel_id=c.id and j.state='failed') failed_jobs
 from sw_private.telegram_channels c;

-- Range union must equal the purchased interval. Never infer access from a story ID.
create function sw_private.covered(pid text) returns boolean language sql stable set search_path='' as $$
 select coalesce((select bool_and(c.enabled and c.permissions_verified_at is not null and p.story_id=c.story_id)
 and range_agg(int4range(c.first_episode,c.last_episode,'[]'))=int4multirange(int4range(p.first_episode,p.last_episode,'[]'))
 from public.access_plans p join sw_private.plan_channel_mappings m on m.plan_id=p.id
 join sw_private.telegram_channels c on c.id=m.channel_id where p.id=pid group by p.id),false)
$$;
-- Editing and publishing must validate the final mappings in the same transaction.
alter function public.admin_save(text,jsonb,text) rename to save_before_telegram;
revoke all on function public.save_before_telegram(text,jsonb,text),public.manage_mapping(text,uuid,boolean) from public,anon,authenticated,service_role;
alter function public.manage_mapping(text,uuid,boolean) rename to mapping_before_telegram;
create function public.manage_mapping(p_plan text,p_channel uuid,p_attach boolean)
 returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.mapping_before_telegram(p_plan,p_channel,p_attach);
 if exists(select from public.access_plans where id=p_plan and active and greatest(selling_minor,renewal_minor)>0 and not sw_private.covered(id)) then
  raise exception 'Deactivate this plan before changing required mappings';end if;
end $$;
revoke all on function public.manage_mapping(text,uuid,boolean) from public,anon,service_role;
grant execute on function public.manage_mapping(text,uuid,boolean) to authenticated;

-- Direct legacy staff edits bypass the composite editor. Validate the final row.
create function sw_private.published_coverage() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.active and greatest(new.selling_minor,new.renewal_minor)>0 and not sw_private.covered(new.id) then
  raise exception 'Verify the complete episode range before activating this plan'; end if;
 return null;
end $$;
revoke all on function sw_private.published_coverage() from public,anon,authenticated,service_role;
create trigger direct_plan_coverage after insert or update on public.access_plans for each row
 when(current_user='authenticated') execute function sw_private.published_coverage();
create function public.admin_save(section text,payload jsonb,action_name text default 'save') returns text
 language plpgsql security definer set search_path='' as $$
declare k text;
begin
 k:=public.save_before_telegram(section,payload,action_name);
 if section='plans' and exists(select from public.access_plans where id=k and active and greatest(selling_minor,renewal_minor)>0 and not sw_private.covered(id))
 or section='bundles' and exists(select from public.bundles b join public.bundle_items m on m.bundle_id=b.id
 where b.id=k and b.active and b.selling_minor>0 and not sw_private.covered(m.plan_id)) then
 raise exception 'Verify and enable private channels for the entire episode range before publishing.';end if;
 if section='customers' and action_name in ('suspend','restore') then
 insert into sw_private.fulfillment_jobs(entitlement_id,kind)
 select id,'grant' from public.entitlements where user_id=k::uuid
 on conflict(entitlement_id,kind) do update set state='queued',run_at=now(),lease=null;
 end if;
 return k;
end $$;
revoke all on function public.admin_save(text,jsonb,text) from public,anon,service_role;
grant execute on function public.admin_save(text,jsonb,text) to authenticated;
alter function sw_private.quote_cart(uuid,jsonb,text,boolean) rename to quote_before_telegram;
create function sw_private.quote_cart(who uuid,entries jsonb,code_in text,for_checkout boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb;
begin
 q:=sw_private.quote_before_telegram(who,entries,code_in,for_checkout);
 if q->>'error' is null and exists(select from jsonb_array_elements(q->'groups') g,
 jsonb_array_elements(g->'lines') l where (l->>'price')::bigint>0 and not sw_private.covered(l->>'plan')) then
 q:=q||'{"error":"Channel coverage is incomplete. This plan cannot be purchased yet."}';end if;
 return q;
end $$;
create function sw_private.payment_coverage() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.order_items i where i.order_id=new.order_id and
 (select range_agg(int4range(c.first_episode,c.last_episode,'[]')) from sw_private.item_channels m
 join sw_private.telegram_channels c on c.id=m.channel_id where m.item_id=i.id and c.enabled
 and c.permissions_verified_at is not null and c.story_id=i.story_id)
 is distinct from int4multirange(int4range(i.first_episode,i.last_episode,'[]'))) then
 raise exception 'Channel coverage has changed';end if;
 return new;
end $$;
revoke all on function sw_private.payment_coverage() from public,anon,authenticated,service_role;
create trigger verified_delivery before insert on sw_private.gateway_orders for each row execute function sw_private.payment_coverage();
-- Existing purchases retain frozen item_channels even after a plan changes.
create view sw_private.tg_access as
 select e.id eid,e.item_id,e.user_id,a.telegram_user_id tid,i.order_id,i.story_title title,c.chat_id chat,
 c.id channel,c.first_episode first_ep,c.last_episode last_ep,e.expires_at,e.status,e.activation_deadline
 from public.entitlements e join public.order_items i on i.id=e.item_id
 join public.orders o on o.id=i.order_id join sw_private.item_channels m on m.item_id=e.item_id
 join sw_private.telegram_channels c on c.id=m.channel_id and c.story_id=i.story_id
 join public.telegram_accounts a on a.user_id=e.user_id join auth.users u on u.id=a.user_id
 where not a.disconnecting and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
 and o.status in ('paid','partially_refunded','free') and c.enabled and c.permissions_verified_at is not null
 and c.first_episode>=i.first_episode and c.last_episode<=i.last_episode
 and ((e.status='active' and e.starts_at<=now() and (i.duration_unit='lifetime' or e.expires_at>now()))
 or (e.status='pending' and (e.activation_deadline is null or e.activation_deadline>now())));
revoke all on sw_private.tg_access from public,anon,authenticated,service_role;
create or replace function public.channel_access(p_user uuid,p_channel uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from sw_private.tg_access where user_id=p_user and channel=p_channel and status='active')
$$;

create function sw_private.resume_delivery(uid uuid) returns void language sql set search_path='' as $$
 insert into sw_private.fulfillment_jobs(entitlement_id,kind)
 select id,'grant' from public.entitlements where user_id=uid and status in ('active','pending')
 on conflict(entitlement_id,kind) do update set state='queued',run_at=now(),attempts=0,last_error=null,lease=null

$$;

create function public.telegram_service(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
<<bot>>
declare
 uid uuid:=(d->>'user')::uuid; tid bigint:=(d->>'tid')::bigint; chat bigint:=(d->>'chat')::bigint;
 eid uuid:=(d->>'eid')::uuid; cid uuid:=(d->>'channel')::uuid; ticket uuid:=(d->>'lease')::uuid;
 token sw_private.telegram_link_tokens; acct public.telegram_accounts; ch sw_private.telegram_channels;
 inv sw_private.telegram_invites; target sw_private.tg_access; job sw_private.fulfillment_jobs;
 ent public.entitlements; removal sw_private.telegram_removals; result jsonb; hits int; active boolean; order_key uuid;
begin
 if op in ('limit_invite','begin','review','confirm','cancel','unlink','links','resend','admin','verify','disable') then
  perform 1 from auth.users where id=uid and email_confirmed_at is not null and (banned_until is null or banned_until<=now()) for update;
  if not found then raise insufficient_privilege;end if;
  if op not in ('review','links') then
   insert into sw_private.checkout_limits as l(actor) values(uid::text||':tg:'||op)
    on conflict(actor) do update set hits=case when l.window_start<now()-interval '1 minute' then 1 else l.hits+1 end,
    window_start=case when l.window_start<now()-interval '1 minute' then now() else l.window_start end returning l.hits into hits;
   if hits>(case when op='limit_invite' then 30 else 6 end) then return '{"limited":true}';end if;
  end if;
  select * into acct from public.telegram_accounts where user_id=uid for update;
 end if;
 if op in ('admin','verify','disable') then
  if not exists(select from public.user_roles where user_id=uid and role in ('owner','administrator')) then raise insufficient_privilege;end if;
  select * into strict ch from sw_private.telegram_channels where id=cid for update;
  if op='admin' then return jsonb_build_object('chat',ch.chat_id);end if;
  update sw_private.telegram_channels set enabled=op='verify',permissions_verified_at=case when op='verify' then now() end where id=cid;
  insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(uid,op,'telegram',cid::text);
 elsif op='bot_permission' then
  select id into cid from sw_private.telegram_channels where chat_id=chat;
  if cid is null then return '{}';end if;
  update sw_private.telegram_channels set enabled=false,permissions_verified_at=null where id=cid;
 elsif op='begin' then
  if acct.user_id is not null then raise insufficient_privilege;end if;
  delete from sw_private.telegram_link_tokens where user_id=uid and expires_at<=now();
  update sw_private.telegram_link_tokens set consumed_at=now(),finished=true where user_id=uid and not finished;
  insert into sw_private.telegram_link_tokens(user_id,token_digest,expires_at,browser_digest)
   values(uid,decode(d->>'hash','hex'),now()+interval '10 minutes',d->>'browser');
 elsif op='claim_link' then
  update sw_private.telegram_link_tokens set consumed_at=now(),candidate=tid,label=left(d->>'name',80)
  where token_digest=decode(d->>'hash','hex') and not finished and expires_at>now() and consumed_at is null
   and tid>0 and not exists(select from public.telegram_accounts where telegram_user_id=tid);
  return jsonb_build_object('ok',found);
 elsif op in ('review','confirm','cancel') then
  select * into token from sw_private.telegram_link_tokens where user_id=uid and not finished and expires_at>now()
   and browser_digest=d->>'browser' for update;
  if op='review' then return jsonb_build_object('challenge',token.challenge,'candidate',token.candidate,'name',token.label,'until',token.expires_at,'disconnecting',acct.disconnecting);end if;
  if token.challenge is null or token.challenge is distinct from (d->>'challenge')::uuid then raise insufficient_privilege;end if;
  if op='confirm' then
   if token.candidate is null or token.consumed_at is null then raise insufficient_privilege;end if;
   insert into public.telegram_accounts(user_id,telegram_user_id,display_name) values(uid,token.candidate,token.label);
   perform sw_private.resume_delivery(uid);
   insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(uid,'linked','telegram_accounts',uid::text);
  end if;
  update sw_private.telegram_link_tokens set consumed_at=now(),finished=true where challenge=token.challenge;
 elsif op='unlink' then
  if acct.user_id is null or acct.disconnecting then raise insufficient_privilege;end if;
  update public.telegram_accounts set disconnecting=true where user_id=uid;
  update sw_private.telegram_invites set invalidated_at=now() where recipient=acct.telegram_user_id and consumed_at is null;
  insert into sw_private.telegram_removals(user_id,channel_id,recipient)
   select uid,channel_id,acct.telegram_user_id from sw_private.channel_memberships where user_id=uid
   union select uid,m.channel_id,acct.telegram_user_id from sw_private.item_channels m join public.entitlements e on e.item_id=m.item_id where e.user_id=uid;
  if not found then
   delete from public.telegram_accounts where user_id=uid;
   insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(uid,'unlinked','telegram_accounts',uid::text);
  end if;
  insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(uid,'disconnect requested','telegram_accounts',uid::text);
 elsif op='remove' then
  update sw_private.telegram_removals set due=now()+interval '90 seconds',lease=ticket
   where (user_id,channel_id)=(select user_id,channel_id from sw_private.telegram_removals where due<=now() order by due for update skip locked limit 1)
   returning * into removal;
  if not found then return '{}';end if;
  return jsonb_build_object('tid',removal.recipient,'chat',(select chat_id from sw_private.telegram_channels where id=removal.channel_id));
 elsif op='removed' then
  select user_id into uid from sw_private.telegram_removals where lease=ticket;
  perform 1 from public.telegram_accounts where user_id=uid and disconnecting for update;
  delete from sw_private.telegram_removals where user_id=uid and lease=ticket returning channel_id into cid;
  if not found then return '{}';end if;
  update sw_private.channel_memberships set status='removed',last_verified_at=now() where channel_id=cid and user_id=uid;
  if not exists(select from sw_private.telegram_removals where user_id=uid) then
   delete from public.telegram_accounts where user_id=uid and disconnecting;
   insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(uid,'unlinked','telegram_accounts',uid::text);
  end if;
 elsif op='update' then
  insert into sw_private.telegram_updates as t(update_id,lease) values((d->>'update')::bigint,ticket)
  on conflict(update_id) do update set claimed_at=now(),lease=ticket where not t.done and t.claimed_at<now()-interval '90 seconds';
  if found then return '{"claimed":true}';end if;
  return jsonb_build_object('done',(select done from sw_private.telegram_updates where update_id=(d->>'update')::bigint));
 elsif op='ack' then
  delete from sw_private.telegram_updates where claimed_at<now()-interval '7 days' and done and update_id in(select update_id from sw_private.telegram_updates where claimed_at<now()-interval '7 days' and done limit 100);
  update sw_private.telegram_updates set done=true where update_id=(d->>'update')::bigint and lease=ticket;
 elsif op='retry' then
  update sw_private.telegram_updates set claimed_at=now()-interval '2 minutes' where update_id=(d->>'update')::bigint and lease=ticket;
 elsif op='stories' then
  select a.user_id into uid from public.telegram_accounts a join auth.users u on u.id=a.user_id where a.telegram_user_id=tid
   and not a.disconnecting and (u.banned_until is null or u.banned_until<=now());
  if uid is null then return '{}';end if;
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select story_title,first_episode,last_episode,status,expires_at
   from public.library_access where user_id=uid and (d->>'filter'<>'access' or status='active')
   order by purchased_at desc limit 9 offset least(10000,greatest(0,(d->>'offset')::int))) x;
  return jsonb_build_object('items',result);
 elsif op='links' then
  select coalesce(jsonb_agg(to_jsonb(x)),'[]') into result from (select a.eid,title,first_ep,last_ep,channel,a.chat,a.tid,
    exists(select from sw_private.channel_memberships where user_id=uid and channel_id=a.channel and status='joined') joined
    from sw_private.tg_access a where a.user_id=uid order by title,first_ep) x;
  return jsonb_build_object('items',result);
 elsif op='limit_invite' then return '{}';

 elsif op='work' then
  select * into job from sw_private.fulfillment_jobs where
    (state in ('queued','failed') and run_at<=now()) or (state='running' and locked_until<=now())
    order by run_at for update skip locked limit 1;
  if not found then return '{}';end if;
  update sw_private.fulfillment_jobs set state='running',lease=ticket,locked_until=now()+interval '3 minutes',attempts=attempts+1 where id=job.id;
  select * into strict ent from public.entitlements where id=job.entitlement_id;
  select * into acct from public.telegram_accounts where user_id=ent.user_id and not disconnecting;
  if job.kind='grant' and acct.user_id is not null then
   update public.orders set fulfillment_status='processing' where id=(select order_id from public.order_items where id=ent.item_id)
    and fulfillment_status in ('pending','failed');
  end if;
  if ent.status='active' and ent.expires_at<=now() or ent.status='pending' and ent.activation_deadline<=now() then
   update public.entitlements set status='expired' where id=ent.id and status=ent.status and (expires_at<=now() or activation_deadline<=now() and status='pending');
  end if;
  select coalesce(jsonb_agg(c.chat_id),'[]') into result from sw_private.item_channels m join sw_private.telegram_channels c on c.id=m.channel_id where m.item_id=ent.item_id;
  return jsonb_build_object('eid',ent.id,'tid',acct.telegram_user_id,'chats',result,'kind',job.kind,'future',ent.starts_at>now(),'attempts',job.attempts+1);
 elsif op='finish' then
  select * into job from sw_private.fulfillment_jobs where lease=ticket and state='running' for update;
  if not found then return '{}';end if;
  select * into strict ent from public.entitlements where id=job.entitlement_id;
  if job.kind='grant' and d->>'error' is not null then
   update public.orders set fulfillment_status='failed' where id=(select order_id from public.order_items where id=ent.item_id)
    and fulfillment_status in ('pending','processing');
  end if;
  update sw_private.fulfillment_jobs set lease=null,locked_until=null,last_error=d->>'error',
    state=case when d->>'error' is not null then 'failed' when ent.starts_at>now() then 'queued' else 'done' end,
    run_at=case when d->>'error' is not null then now()+make_interval(secs=>greatest(5,(d->>'delay')::int))
     when ent.starts_at>now() then ent.starts_at else run_at end where id=job.id;
 elsif op='authorize' then
  select * into inv from sw_private.telegram_invites where invite_digest=decode(d->>'hash','hex') and recipient=tid
   and invalidated_at is null and expires_at>now() and consumed_at is null for update;
  if inv.id is null then return '{}';end if;
  select * into target from sw_private.tg_access where tg_access.eid=inv.entitlement_id and channel=inv.channel_id and tg_access.tid=bot.tid and tg_access.chat=bot.chat;
  if not found then return '{}';end if;
  return jsonb_build_object('eid',target.eid);
 elsif op in ('inspect','issue','member','sent') then
  select * into ch from sw_private.telegram_channels where chat_id=bot.chat;
  if ch.id is null or (not ch.enabled and not exists(select from sw_private.item_channels where channel_id=ch.id)) then return '{}';end if;
  select * into acct from public.telegram_accounts where telegram_user_id=tid for update;
  select * into target from sw_private.tg_access a where a.chat=bot.chat and a.tid=bot.tid
    and (bot.eid is null or a.eid=bot.eid) order by a.expires_at desc nulls first limit 1;
  active:=exists(select from sw_private.tg_access a where a.chat=bot.chat and a.tid=bot.tid);
  if op='inspect' then
   return jsonb_build_object('managed',true,'authorized',active,'eligible',target.eid is not null,
    'title',target.title,'first',target.first_ep,'last',target.last_ep,'until',coalesce(target.expires_at,target.activation_deadline),
    'sent',exists(select from sw_private.telegram_invites where entitlement_id=target.eid and channel_id=ch.id and recipient=tid
      and consumed_at is null and invalidated_at is null and expires_at>now()+interval '30 seconds' and sent_at is not null));
  elsif op='issue' then
   if target.eid is null or eid is null then raise insufficient_privilege;end if;
   insert into sw_private.telegram_invites(item_id,channel_id,entitlement_id,invite_digest,expires_at,recipient)
    values(target.item_id,ch.id,target.eid,decode(d->>'hash','hex'),least(now()+interval '16 minutes',to_timestamp((d->>'expiry')::bigint)),tid);
  elsif op='sent' then
   update sw_private.telegram_invites set sent_at=now() where invite_digest=decode(d->>'hash','hex') and recipient=tid;
  elsif op='member' then
   if acct.user_id is null then return jsonb_build_object('remove',true);end if;
   if d->>'status'='joined' and not active then return '{"remove":true}';end if;
   insert into sw_private.channel_memberships(user_id,channel_id,status,last_verified_at) values(acct.user_id,ch.id,d->>'status',now())
    on conflict(user_id,channel_id) do update set status=excluded.status,last_verified_at=now();
   if d->>'status'='joined' then
    update sw_private.telegram_invites set consumed_at=now() where recipient=tid and channel_id=ch.id and consumed_at is null;
    for target in select * from sw_private.tg_access a where a.tid=bot.tid and a.channel=ch.id and a.status='pending' loop
     perform public.activate_join(target.eid,acct.user_id,ch.id);
    end loop;
    for order_key in select distinct a.order_id from sw_private.tg_access a where a.tid=bot.tid and a.channel=ch.id loop
     if not exists(select from public.order_items i where i.order_id=order_key and
      (not exists(select from sw_private.item_channels where item_id=i.id) or exists(select from sw_private.item_channels m
       where m.item_id=i.id and not exists(select from sw_private.channel_memberships cm where cm.user_id=acct.user_id and cm.channel_id=m.channel_id and cm.status='joined')))) then
       update public.orders set fulfillment_status='fulfilled' where id=order_key and fulfillment_status in ('pending','processing','failed');
     end if;
    end loop;
   end if;
  end if;
 else raise insufficient_privilege;end if;
 if op in ('verify','disable','bot_permission') then
  if op<>'verify' then
   update sw_private.telegram_invites set invalidated_at=now() where channel_id=cid and consumed_at is null;
   update public.access_plans set active=false where id in(select plan_id from sw_private.plan_channel_mappings where channel_id=cid) and active;
  end if;
  insert into sw_private.fulfillment_jobs(entitlement_id,kind)
   select e.id,'grant' from public.entitlements e join sw_private.item_channels m on m.item_id=e.item_id where m.channel_id=cid
   on conflict(entitlement_id,kind) do update set state='queued',run_at=now(),lease=null;
 end if;
 return '{}';
end $$;
revoke all on function sw_private.covered(text),sw_private.resume_delivery(uuid),sw_private.quote_cart(uuid,jsonb,text,boolean),public.telegram_service(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.telegram_service(text,jsonb) to service_role;
commit;
