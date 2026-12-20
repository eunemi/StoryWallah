begin;
set local timezone='UTC';
-- All clocks and leases are owned by Postgres. Only the service role dispatches work.
alter table public.entitlements add revoke_at timestamptz, add inspect_at timestamptz default now(),
 add expiry_override boolean not null default false;
create index due_revocations on public.entitlements(revoke_at) where revoke_at is not null;
create index due_inspections on public.entitlements(inspect_at) where inspect_at is not null;
create index invite_timeout on sw_private.telegram_invites(expires_at) where invalidated_at is null and consumed_at is null;
create index stale_fulfillment on sw_private.fulfillment_jobs(locked_until) where state='running';
alter table sw_private.fulfillment_jobs add verified_chats bigint[] not null default '{}';
-- Preserve channel progress across interrupted calls. A fresh reconciliation starts over.
create function sw_private.clear_progress() returns trigger language plpgsql set search_path='' as $$
begin
 if new.state='done' or (new.state='queued' and (old.state<>'running' or new.attempts=0)) then new.verified_chats:='{}';end if;
 return new;
end $$;
create trigger clear_progress before update of state on sw_private.fulfillment_jobs for each row execute function sw_private.clear_progress();
revoke all on function sw_private.clear_progress() from public,anon,authenticated,service_role;
create index fulfillment_lease on sw_private.fulfillment_jobs(lease) where lease is not null;
alter table sw_private.gateway_orders add next_check timestamptz default now()+interval '2 minutes',add check_error text;
create index gateway_due on sw_private.gateway_orders(next_check) where next_check is not null;
alter table sw_private.telegram_removals add attempts int not null default 0,add last_error text;
create index detach_due on sw_private.telegram_removals(due);
create table sw_private.automation (
 singleton boolean primary key default true check(singleton),started timestamptz,completed timestamptz,
 next_run timestamptz, telegram_resume timestamptz,reminders int[] not null default '{168,72,24}'
);
insert into sw_private.automation default values;
create table sw_private.disputes(
 id text primary key,order_id uuid not null references public.orders,status text not null,updated_at timestamptz default now()
);
create index disputed_orders on sw_private.disputes(order_id);
create table sw_private.templates(
 kind text primary key check(kind ~ '^[a-z_]{2,40}$'), body text not null check(length(trim(body)) between 1 and 1200),
 enabled boolean not null default true,channels text[] not null default '{website,telegram,email}'
 check(channels <@ array['website','telegram','email'] and cardinality(channels)>0)
);
insert into sw_private.templates(kind,body) values
 ('payment','Payment confirmed · {amount} received for order {order}.'),
 ('activated','{story} · Episodes {range} are active. Access ends {expiry}.'),
 ('reminder','{story} · Episodes {range} expire {expiry} ({remaining} remaining). Review renewal options in your StoryWallah library.'),
 ('expired','{story} · Episodes {range} expired {expiry}. Review your library for eligible plans.'),
 ('renewed','Renewal confirmed for {story} · {duration}. Your new end date is {expiry}.'),
 ('restored','Your access to {story} has been restored. Check your personal channel invitations.'),
 ('payment_failed','Payment failed for order {order}. Check your order status before retrying.'),
 ('refund','Refund confirmed for order {order} · {refund}.'),
 ('delivery_failed','Delivery needs attention for {story}. Check Telegram settings or contact support.'),
 ('revoked','Access has been withdrawn for {story}. Contact support for help.'),
 ('announcement','{message}');
create table sw_private.broadcasts(
 id uuid primary key default gen_random_uuid(), kind text references sw_private.templates,
 message text not null, last_user uuid, created_at timestamptz default now(),done boolean default false
);
alter table sw_private.notification_jobs add medium text not null default 'website',
 add eid uuid references public.entitlements,add vars jsonb default '{}',add body text,
 add lease uuid,add last_error text,add sent_at timestamptz,add read_at timestamptz,
 add created_at timestamptz default now(), add cancelled boolean default false;
create index notification_history on sw_private.notification_jobs(created_at desc);
create index notification_access on sw_private.notification_jobs(eid,kind);
create index notification_inbox on sw_private.notification_jobs(user_id,sent_at desc) where medium='website' and sent_at is not null;
create index notification_recovery on sw_private.notification_jobs(locked_until) where state='running';
create index notification_lease on sw_private.notification_jobs(lease) where lease is not null;
do $$ declare n text; begin
 foreach n in array array['automation','templates','broadcasts','disputes'] loop
 execute format('alter table sw_private.%I enable row level security',n);
 execute format('revoke all on sw_private.%I from public,anon,authenticated,service_role',n);
 end loop;
end $$;

create function sw_private.notify_user(uid uuid,k text,key text,ent uuid default null,extra jsonb default '{}',due timestamptz default now())
 returns void language sql set search_path='' as $$
 insert into sw_private.notification_jobs(user_id,kind,dedupe_key,eid,vars,medium,run_at)
 select uid,k,key||':'||medium,ent,extra,medium,due from sw_private.templates t,unnest(t.channels) medium
 where t.kind=k and t.enabled on conflict(dedupe_key) do nothing
$$;

create function sw_private.queue_access(ent uuid,k text,due timestamptz default now()) returns void language sql set search_path='' as $$
 insert into sw_private.fulfillment_jobs(entitlement_id,kind,run_at) values(ent,k,due)
 on conflict(entitlement_id,kind) do update set state='queued',run_at=excluded.run_at,lease=null,locked_until=null,last_error=null,attempts=0
$$;

-- A range upgrade may leave a subset of the old channels uncovered.
-- Retire a removal only when every frozen channel still has another valid grant.
create function sw_private.retire_removal(prior_id uuid) returns void language sql set search_path='' as $$
 update sw_private.fulfillment_jobs j set state='done',last_error=null,lease=null,locked_until=null
 from public.entitlements prior where prior.id=prior_id and prior.status='expired'
 and j.entitlement_id=prior.id and j.kind='recheck' and j.state<>'done'
 and exists(select from sw_private.item_channels where item_id=prior.item_id)
 and not exists(select from sw_private.item_channels m where m.item_id=prior.item_id and not exists(
   select from sw_private.tg_access a where a.user_id=prior.user_id and a.channel=m.channel_id and a.eid<>prior.id and a.status='active'))
$$;
revoke all on function sw_private.retire_removal(uuid) from public,anon,authenticated,service_role;

create function sw_private.transition_access() returns trigger language plpgsql set search_path='' set timezone='UTC' as $$
declare tag text:=new.id::text||':'||gen_random_uuid(); previous public.entitlements; k text;
begin
 if tg_op='UPDATE' and (old.status,old.starts_at,old.expires_at,old.revoke_at) is not distinct from
  (new.status,new.starts_at,new.expires_at,new.revoke_at) then return null;end if;
 insert into sw_private.access_events(entitlement_id,event_key,kind) values(new.id,tag,new.status);
 update sw_private.notification_jobs set cancelled=true,state='done',lease=null where eid=new.id
  and kind in ('activated','reminder','expired','restored') and state<>'done';
 if new.status in ('expired','revoked','suspended') then
  update sw_private.fulfillment_jobs set lease=null,locked_until=null,state='done' where entitlement_id=new.id and kind='grant' and state<>'done';
  update sw_private.telegram_invites set invalidated_at=now() where entitlement_id=new.id and consumed_at is null and invalidated_at is null;
  perform sw_private.queue_access(new.id,'recheck');
  if new.status='expired' then perform sw_private.retire_removal(new.id);end if;
  if new.status<>'expired' or not exists(select from public.entitlements where renews_id=new.id and status='active' and starts_at<=now() and (expires_at is null or expires_at>now())) then
   perform sw_private.notify_user(new.user_id,case when new.status='expired' then 'expired' else 'revoked' end,tag,new.id);
  end if;
 elsif new.status='active' then
  if new.expires_at is not null then perform sw_private.queue_access(new.id,'recheck',new.expires_at);end if;
  if tg_op='INSERT' or old.status<>'active' or (old.revoke_at<=now() and new.revoke_at is null) then
   perform sw_private.queue_access(new.id,'grant',greatest(now(),new.starts_at));
   k:='activated';
   if old.status in ('suspended','revoked','expired') or old.revoke_at<=now() then k:='restored';
   elsif new.renews_id is not null then
    select * into previous from public.entitlements where id=new.renews_id;
    perform sw_private.retire_removal(previous.id);
    update sw_private.notification_jobs set cancelled=true,state='done',lease=null where eid=previous.id and kind in ('reminder','expired') and state<>'done';
    perform sw_private.notify_user(new.user_id,'renewed','renew:'||new.id,new.id);
    if previous.status='expired' or previous.expires_at<=now() then k:='restored';end if;
   end if;
   perform sw_private.notify_user(new.user_id,k,tag,new.id,'{}',greatest(now(),new.starts_at));
  end if;
 end if;
 return null;
end $$;
create trigger lifecycle_transition after insert or update of status,expires_at,starts_at,revoke_at on public.entitlements
 for each row execute function sw_private.transition_access();

-- One inbox alert per team member per failure class per UTC hour.
create function sw_private.alert_admins(category text) returns void language sql set search_path='' as $$
 insert into sw_private.notification_jobs(user_id,kind,dedupe_key,medium,state,body,sent_at)
 select user_id,'automation_alert',user_id||':'||category||':'||floor(extract(epoch from now())/3600),'website','done',
  category||' needs attention. Review the automation dashboard for retry details.',now()
 from public.user_roles where role in ('owner','administrator')
 on conflict(dedupe_key) do nothing
$$;
revoke all on function sw_private.alert_admins(text) from public,anon,authenticated,service_role;

create function sw_private.notify_event() returns trigger language plpgsql set search_path='' as $$
declare o public.orders; uid uuid;
begin
 if tg_table_name='orders' then
  if new.status='paid' and old.status<>'paid' then
   perform sw_private.notify_user(new.user_id,'payment','paid:'||new.id,null,jsonb_build_object('order',new.id));
  end if;
  if new.status in ('refunded','partially_refunded') then
   update sw_private.gateway_orders set next_check=case when new.status='refunded' then null else now()+interval '1 day' end where order_id=new.id;
  end if;
 elsif tg_table_name='gateway_orders' then
  if new.attempt='failed' and (old.attempt,old.last_payment) is distinct from (new.attempt,new.last_payment) then
   select user_id into uid from public.orders where id=new.order_id;
   perform sw_private.notify_user(uid,'payment_failed','failed:'||new.order_id||coalesce(new.last_payment,''),null,jsonb_build_object('order',new.order_id));
  end if;
 elsif tg_table_name='refunds' then
  if new.state='processed' then
   select a.* into strict o from public.orders a join sw_private.payments p on p.order_id=a.id where p.id=new.payment_id;
   perform sw_private.notify_user(o.user_id,'refund','refund:'||new.id,null,jsonb_build_object('order',o.id,'refund',o.currency||' '||round(new.amount_minor/100.0,2)));
  end if;
 elsif tg_table_name='fulfillment_jobs' then
  if new.state='failed' and (new.attempts=1 or old.last_error is null) then
   perform sw_private.alert_admins('Telegram '||new.kind);
   if new.kind='grant' then
    select user_id into uid from public.entitlements where id=new.entitlement_id;
    perform sw_private.notify_user(uid,'delivery_failed','failed:'||new.id,new.entitlement_id);
   end if;
  end if;
  if new.state in ('failed','done') and old.state='running' then
   insert into sw_private.access_events(entitlement_id,event_key,kind)
    values(new.entitlement_id,gen_random_uuid()::text,new.kind||' · '||new.state||coalesce(' · '||new.last_error,''));
  end if;
 end if;
 return null;
end $$;
create trigger payment_notice after update of status on public.orders for each row execute function sw_private.notify_event();
create trigger attempt_notice after update of attempt on sw_private.gateway_orders for each row execute function sw_private.notify_event();
create trigger refund_notice after insert or update of state on sw_private.refunds for each row execute function sw_private.notify_event();
create trigger delivery_notice after update of state on sw_private.fulfillment_jobs for each row execute function sw_private.notify_event();

-- Explicit limits apply immediately, even if the scheduler has been offline.
alter view sw_private.tg_access rename to tg_before_lifecycle;
create view sw_private.tg_access as select a.* from sw_private.tg_before_lifecycle a join public.entitlements e on e.id=a.eid
 join public.order_items i on i.id=e.item_id
 where (e.revoke_at is null or e.revoke_at>now()) and (e.expires_at is null or e.expires_at>now())
 and (e.status='pending' or e.expires_at is not null or i.duration_unit='lifetime')
 and not exists(select from sw_private.disputes where order_id=a.order_id and status not in ('won','closed'));
revoke all on sw_private.tg_access from public,anon,authenticated,service_role;
create or replace function public.channel_access(p_user uuid,p_channel uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from sw_private.tg_access where user_id=p_user and channel=p_channel and status='active')
$$;

-- Small, restartable passes. Other runners skip rows already owned by a peer.
create function sw_private.sweep(n int) returns int language plpgsql set search_path='' set timezone='UTC' as $$
declare total int:=0; affected int; h int; e public.entitlements; b sw_private.broadcasts; uid uuid; last_id uuid; item public.order_items;
begin
 with due as (select id from public.entitlements where revoke_at<=now() order by revoke_at limit n for update skip locked)
 update public.entitlements set status='revoked',revoke_at=null where id in(select id from due);
 get diagnostics total=row_count;
 with due as (select id from public.entitlements where status='active' and expires_at<=now() order by expires_at limit n for update skip locked)
 update public.entitlements set status='expired' where id in(select id from due);
 get diagnostics affected=row_count; total:=total+affected;
 with due as (select id from public.entitlements where status='pending' and activation_deadline<=now() order by activation_deadline limit n for update skip locked)
 update public.entitlements set status='expired' where id in(select id from due);
 get diagnostics affected=row_count; total:=total+affected;
 update sw_private.telegram_invites set invalidated_at=now() where id in
 (select id from sw_private.telegram_invites where expires_at<=now() and consumed_at is null and invalidated_at is null order by expires_at limit n for update skip locked);
 -- Only select the most recent applicable reminder after downtime.
 foreach h in array (select reminders from sw_private.automation) loop
  with due as (
   select a.id,a.user_id,a.expires_at from public.entitlements a
   where a.status='active' and a.expires_at>now() and a.expires_at<=now()+make_interval(hours=>h)
   and a.expires_at-make_interval(hours=>h)>=a.starts_at and (a.revoke_at is null or a.revoke_at>=a.expires_at)
   and not exists(select from public.entitlements r where r.renews_id=a.id and r.status='active')
   and not exists(select from unnest((select reminders from sw_private.automation)::int[]) t where t<h and a.expires_at<=now()+make_interval(hours=>t))
   and not exists(select from sw_private.notification_jobs j where j.eid=a.id and j.kind='reminder' and j.vars->>'hours'=h::text and j.vars->>'end'=extract(epoch from a.expires_at)::text)
   order by a.expires_at limit n for update skip locked)
  insert into sw_private.notification_jobs(user_id,kind,dedupe_key,eid,vars,medium)
   select d.user_id,'reminder',d.id||':remind:'||extract(epoch from d.expires_at)||':'||h||':'||m,d.id,
    jsonb_build_object('hours',h,'end',extract(epoch from d.expires_at)::text),m
    from due d,sw_private.templates t,unnest(t.channels) m where t.kind='reminder' and t.enabled
    on conflict(dedupe_key) do nothing;
 end loop;
 -- Periodic verification is limited to known item mappings.
 for e in select * from public.entitlements where inspect_at<=now() order by inspect_at limit n for update skip locked loop
  select * into strict item from public.order_items where id=e.item_id;
  if e.status='active' and e.expires_at is null and item.duration_unit<>'lifetime' then
   update public.entitlements set expires_at=sw_private.ends_at(e.starts_at,item.duration_unit,item.duration_count) where id=e.id;
  elsif e.status='active' and not e.expiry_override and item.duration_unit<>'lifetime'
   and e.expires_at is distinct from sw_private.ends_at(e.starts_at,item.duration_unit,item.duration_count) then
   insert into sw_private.access_events(entitlement_id,event_key,kind) values(e.id,'inconsistent:'||e.id,'Check expiry against snapshot') on conflict do nothing;
  end if;
  if e.status in ('active','pending') and exists(select from public.telegram_accounts where user_id=e.user_id) then
   insert into sw_private.fulfillment_jobs(entitlement_id,kind,run_at)
    values(e.id,'grant',case when e.status='active' then greatest(now(),e.starts_at) else now() end)
    on conflict(entitlement_id,kind) do update set state='queued',run_at=excluded.run_at,attempts=0
    where sw_private.fulfillment_jobs.state='done';
  elsif e.status in ('expired','revoked','suspended') and exists(select from sw_private.item_channels m
    join sw_private.channel_memberships cm on cm.user_id=e.user_id and cm.channel_id=m.channel_id
    where m.item_id=e.item_id and cm.status='joined' and not public.channel_access(e.user_id,m.channel_id)) then
   insert into sw_private.fulfillment_jobs(entitlement_id,kind) values(e.id,'recheck')
    on conflict(entitlement_id,kind) do update set state='queued',run_at=now(),attempts=0 where sw_private.fulfillment_jobs.state='done';
  end if;
  update public.entitlements set inspect_at=case when status in ('active','pending') then now()+interval '12 hours'
    end where id=e.id;
 end loop;
 select * into b from sw_private.broadcasts where not done order by created_at limit 1 for update skip locked;
 if found then
  for uid in select id from auth.users where id>coalesce(b.last_user,'00000000-0000-0000-0000-000000000000'::uuid) and created_at<=b.created_at and email_confirmed_at is not null order by id limit n loop
   perform sw_private.notify_user(uid,b.kind,b.id||':'||uid,null,jsonb_build_object('message',b.message));
   last_id:=uid;
  end loop;
  update sw_private.broadcasts set last_user=last_id,done=last_id is null where id=b.id;
 end if;
 return total;
end $$;

create function sw_private.claim_notice(ticket uuid) returns jsonb language plpgsql set search_path='' set timezone='UTC' as $$
declare j sw_private.notification_jobs;t sw_private.templates; e public.entitlements; i public.order_items; o public.orders;
 pref public.notification_preferences; customer text; recipient text; deadline timestamptz; skip_job boolean;
begin
 select * into j from sw_private.notification_jobs where
 (state in ('queued','failed') and run_at<=now()) or (state='running' and locked_until<=now())
 order by run_at,id limit 1 for update skip locked;
 if not found then return '{}';end if;
 select * into strict t from sw_private.templates where kind=j.kind;
 select * into pref from public.notification_preferences where user_id=j.user_id;
 select case j.medium when 'email' then case when u.email_confirmed_at is not null then u.email end
  when 'telegram' then a.telegram_user_id::text else 'website' end,coalesce(p.display_name,'Listener')
 into recipient,customer from auth.users u left join public.profiles p on p.user_id=u.id
 left join public.telegram_accounts a on a.user_id=u.id and not a.disconnecting
 where u.id=j.user_id and (u.banned_until is null or u.banned_until<=now());
 if j.eid is not null then
  select * into e from public.entitlements where id=j.eid;
  select * into i from public.order_items where id=e.item_id;
  deadline:=coalesce(e.expires_at,case when e.status<>'active' then e.activation_deadline end);
 end if;
 select * into o from public.orders where id=coalesce(i.order_id,(j.vars->>'order')::uuid);
 skip_job:=not t.enabled or not j.medium=any(t.channels) or recipient is null or j.cancelled;
 if not j.vars?'test' then
  skip_job:=skip_job or (j.kind='reminder' and (pref.access_reminders is not true or e.status<>'active' or deadline<=now()
    or j.vars->>'end' is distinct from extract(epoch from deadline)::text
    or not (j.vars->>'hours')::int=any((select reminders from sw_private.automation)::int[])
    or exists(select from unnest((select reminders from sw_private.automation)::int[]) h where h<(j.vars->>'hours')::int and deadline<=now()+make_interval(hours=>h))
    or exists(select from public.entitlements where renews_id=j.eid and status='active')))
   or (j.kind='expired' and (e.status<>'expired' or exists(select from public.entitlements where renews_id=j.eid and status='active' and starts_at<=now())))
   or (j.kind in ('activated','renewed','restored') and (e.status<>'active' or e.expires_at<=now()))
   or (j.kind='revoked' and e.status not in ('revoked','suspended'))
   or (j.kind='delivery_failed' and not exists(select from sw_private.fulfillment_jobs where entitlement_id=j.eid and kind='grant' and state='failed'))
   or (j.kind='payment_failed' and o.status in ('paid','free','refunded','partially_refunded'))
   or ((j.kind='announcement' or j.kind like 'custom_%') and pref.story_updates is not true);
 end if;
 if skip_job then
  update sw_private.notification_jobs set state='done',cancelled=true,lease=null,locked_until=null where id=j.id;
  return '{"skip":true}';
 end if;
 update sw_private.notification_jobs set lease=ticket,locked_until=now()+interval '3 minutes',attempts=attempts+1,state='running' where id=j.id;
 return jsonb_build_object('id',j.id,'template',t.body,'medium',j.medium,'recipient',recipient,'body',j.body,'attempt',j.attempts+1,
 'vars',jsonb_build_object('customer',customer,'story',i.story_title,'range',i.first_episode||'–'||i.last_episode,
 'duration',case when i.duration_unit='lifetime' then 'Lifetime' else i.duration_count||' '||i.duration_unit end,
 'remaining',greatest(0,ceil(extract(epoch from (deadline-now()))/60))||' min',
 'expiry',coalesce(to_char(deadline,'DD Mon YYYY HH24:MI:SS "UTC"'),'No expiry'),'order',o.id,
 'amount',o.currency||' '||round(o.paid_minor/100.0,2))||j.vars);
end $$;

create function public.lifecycle_worker(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare ticket uuid:=(d->>'lease')::uuid; n int; res jsonb; g sw_private.gateway_orders; payment uuid; reason text:=left(d->>'error',100);
begin
 if op='may_remove' then
  -- Keep a purchaser protected even when a permissions incident disables new invitations.
  return to_jsonb(not exists(select from public.telegram_accounts a join auth.users u on u.id=a.user_id
   join public.entitlements e on e.user_id=u.id join public.order_items i on i.id=e.item_id
   join public.orders o on o.id=i.order_id join sw_private.item_channels m on m.item_id=i.id
   join sw_private.telegram_channels c on c.id=m.channel_id
   where c.chat_id=(d->>'chat')::bigint and a.telegram_user_id=(d->>'tid')::bigint and not a.disconnecting
   and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
   and o.status in ('paid','free','partially_refunded') and (e.revoke_at is null or e.revoke_at>now())
   and ((e.status='active' and e.starts_at<=now() and (e.expires_at>now() or e.expires_at is null and i.duration_unit='lifetime'))
    or (e.status='pending' and (e.activation_deadline is null or e.activation_deadline>now())))
   and not exists(select from sw_private.disputes where order_id=o.id and status not in ('won','closed'))));
 elsif op='invited' then
  return to_jsonb(exists(select from sw_private.telegram_invites i join sw_private.telegram_channels c on c.id=i.channel_id
   where i.entitlement_id=(d->>'eid')::uuid and c.chat_id=(d->>'chat')::bigint and i.recipient=(d->>'tid')::bigint
    and i.sent_at is not null and (i.invalidated_at is null or i.invalidated_at>=i.expires_at) and i.consumed_at is null
    and i.created_at>=coalesce((select starts_at from public.entitlements where id=i.entitlement_id),'-infinity'::timestamptz)));
 elsif op='progress' then
  return jsonb_build_object('done',coalesce((select verified_chats from sw_private.fulfillment_jobs where lease=ticket),'{}'::bigint[]));
 elsif op='current' then
  return to_jsonb(exists(select from sw_private.fulfillment_jobs j join public.entitlements e on e.id=j.entitlement_id
   join public.telegram_accounts a on a.user_id=e.user_id where j.lease=ticket and j.locked_until>now() and not a.disconnecting and a.telegram_user_id=(d->>'tid')::bigint));
 elsif op='checkpoint' then
  update sw_private.fulfillment_jobs set verified_chats=array_append(verified_chats,(d->>'chat')::bigint) where lease=ticket and state='running';
 elsif op='yield' then
  update sw_private.fulfillment_jobs set lease=null,state='queued',locked_until=null,run_at=now() where lease=ticket and state='running';
 elsif op='paused' then return coalesce((select to_jsonb(telegram_resume>now()) from sw_private.automation),'false'::jsonb);
 elsif op='tick' then
  n:=sw_private.sweep(250);
  update sw_private.automation set started=now(),next_run=date_trunc('minute',now())+case when extract(second from now())<30 then interval '30 sec' else interval '60 sec' end;
  return jsonb_build_object('expired',n,'paused',coalesce((select telegram_resume>now() from sw_private.automation),false));
 elsif op='heartbeat' then
  update sw_private.automation set completed=now(),next_run=date_trunc('minute',now())+case when extract(second from now())<30 then interval '30 sec' else interval '60 sec' end;
 elsif op='throttle' then
  update sw_private.automation set telegram_resume=greatest(telegram_resume,now()+make_interval(secs=>greatest(1,(d->>'delay')::int)));
 elsif op='claim' and ticket is not null then
  return sw_private.claim_notice(ticket);
 elsif op='notice' and ticket is not null then
  update sw_private.notification_jobs set state=case when reason is null then 'done' else 'failed' end,
   body=left(d->>'body',3500),last_error=reason,locked_until=null,lease=null,cancelled=coalesce((d->>'skip')::boolean,false),
   sent_at=case when reason is null and not d?'skip' then now() end,
   run_at=now()+make_interval(secs=>greatest(5,(d->>'delay')::int))
   where lease=ticket and state='running' returning attempts into n;
  if reason is not null and n=1 then perform sw_private.alert_admins('Notification delivery');end if;
 elsif op='payment' then
  select * into g from sw_private.gateway_orders where next_check<=now() and mode=d->>'mode' order by next_check limit 1 for update skip locked;
  if not found then return '{}';end if;
  update sw_private.gateway_orders set next_check=now()+interval '5 minutes' where order_id=g.order_id;
  return jsonb_build_object('id',g.order_id);
 elsif op='checked' then
  update sw_private.gateway_orders a set check_error=reason,next_check=case
    when reason is not null then now()+interval '15 minutes'
    when o.status='payment_processing' then now()+case when o.created_at>now()-interval '1 day' then interval '5 minutes' else interval '1 day' end
    when o.status in ('paid','partially_refunded') then now()+interval '1 day' end
    from public.orders o where o.id=a.order_id and a.order_id=(d->>'id')::uuid;
  if reason is not null then perform sw_private.alert_admins('Payment verification');end if;
 elsif op='dispute' then
  select p.order_id into strict payment from sw_private.payments p join sw_private.gateway_orders a using(order_id)
   where p.gateway='razorpay' and p.transaction_id=d->>'payment' and a.mode=d->>'mode';
  insert into sw_private.disputes(id,order_id,status) values(d->>'id',payment,d->>'status')
   on conflict(id) do update set status=excluded.status,updated_at=now()
   where sw_private.disputes.order_id=excluded.order_id and sw_private.disputes.status not in ('lost','won','closed');
  if found and d->>'status' not in ('won','closed') then
   update public.entitlements set status=case when d->>'status'='lost' then 'revoked' else 'suspended' end
    where item_id in(select id from public.order_items where order_id=payment) and status in ('active','pending','suspended');
  end if;
  insert into sw_private.audit_logs(action,resource,resource_id,reason) values('dispute','orders',payment::text,d->>'status');
 elsif op='disconnect_check' then
  return jsonb_build_object('allowed',exists(select from sw_private.telegram_removals r join public.telegram_accounts a using(user_id)
    where r.lease=ticket and a.disconnecting and r.recipient=a.telegram_user_id and r.recipient=(d->>'tid')::bigint));
 elsif op='disconnect_failed' then
  update sw_private.telegram_removals set attempts=attempts+1,last_error=reason,lease=null,
   due=now()+make_interval(secs=>greatest((d->>'delay')::int,least(3600,10*2^least(attempts,9)))) where lease=ticket;
  if found then perform sw_private.alert_admins('Telegram disconnect');end if;
 elsif op='repair' then
  perform sw_private.resume_delivery(user_id) from public.telegram_accounts where telegram_user_id=(d->>'tid')::bigint and not disconnecting;
 else raise insufficient_privilege;end if;
 return '{}';
end $$;
revoke all on function public.lifecycle_worker(text,jsonb) from public,anon,authenticated;
grant execute on function public.lifecycle_worker(text,jsonb) to service_role;

create or replace view public.purchased_access with (security_invoker=true) as
 select e.id,e.user_id,i.story_title,i.story_id::text,i.plan_name,i.first_episode,i.last_episode,
 e.created_at purchased_at,e.expires_at,i.duration_unit='lifetime' and e.expires_at is null lifetime,
 case when e.revoke_at<=now() then 'revoked' when e.status in ('revoked','suspended','expired') then e.status
      when e.expires_at<=now() or (e.status='pending' and e.activation_deadline<=now()) then 'expired'
      when e.status='pending' then 'awaiting_activation'
      when e.starts_at>now() then 'scheduled'
      else 'active' end status, e.starts_at
 from public.entitlements e join public.order_items i on i.id=e.item_id
 union all
 select id,user_id,story_title,story_id,plan_name,first_episode,last_episode,purchased_at,expires_at,false,
 case when status='active' and expires_at<=now() then 'expired' else status end,null::timestamptz from sw_private.story_access;

create or replace view sw_private.a_access as select a.*,u.email,e.revoke_at,e.id is not null managed,
 (select string_agg(to_char(h.created_at at time zone 'UTC','YYYY-MM-DD HH24:MI:SS')||' UTC · '||h.kind,' / ' order by h.created_at desc)
 from (select kind,created_at from sw_private.access_events where entitlement_id=a.id order by created_at desc limit 20) h) history
 from public.library_access a join auth.users u on u.id=a.user_id left join public.entitlements e on e.id=a.id;

-- Freeze a complimentary grant just like a zero-price checkout, including channel coverage.
alter function public.admin_save(text,jsonb,text) rename to save_before_lifecycle;
revoke all on function public.save_before_lifecycle(text,jsonb,text) from public,anon,authenticated,service_role;
create function public.admin_save(section text,payload jsonb,action_name text default 'save') returns text
 language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare k text:=payload->>'id'; why text:=nullif(trim(payload->>'reason'),''); at_time timestamptz;
 ent public.entitlements; oid uuid; iid uuid; gift sw_private.gifts; n int;
begin
 if section not in ('access','customers') then return public.save_before_lifecycle(section,payload,action_name);end if;
 if not sw_private.allowed('automation') or why is null or length(why)>300 then raise insufficient_privilege;end if;
 if section='customers' then
  k:=public.save_before_lifecycle(section,payload,action_name);
  if action_name='grant' and sw_private.covered(payload->>'plan_id') then
   delete from sw_private.gifts where user_id=k::uuid and plan_id=payload->>'plan_id' and created_at=now() returning * into strict gift;
   insert into public.orders(user_id,request_id,currency,subtotal_minor,discount_minor,total_minor,status,accepted_at)
    select gift.user_id,gift.id,currency,0,0,0,'free',now() from public.access_plans where id=gift.plan_id returning id into oid;
   insert into public.order_items(order_id,user_id,plan_id,story_id,currency,plan_name,story_title,first_episode,last_episode,
    duration_unit,duration_count,activation,price_minor,terms)
   select oid,gift.user_id,gift.plan_id,gift.story_id,currency,'Complimentary · '||gift.plan_name,gift.story_title,
    gift.first_episode,gift.last_episode,'day',(payload->>'days')::int,'immediate',0,'{"complimentary":true}'
    from public.access_plans where id=gift.plan_id returning id into iid;
   insert into sw_private.item_channels(item_id,channel_id) select iid,channel_id from sw_private.plan_channel_mappings where plan_id=gift.plan_id;
   insert into public.entitlements(id,item_id,user_id,starts_at,expires_at,status)
    values(gift.id,iid,gift.user_id,gift.created_at,gift.expires_at,'active');
   insert into sw_private.audit_logs(actor_id,action,resource,resource_id,reason) values(auth.uid(),'grant','access',gift.id::text,why);
  elsif action_name in ('suspend','restore') then
   if action_name='suspend' then
    update sw_private.telegram_invites set invalidated_at=now() where entitlement_id in(select id from public.entitlements where user_id=k::uuid)
     and invalidated_at is null and consumed_at is null;
   end if;
   insert into sw_private.access_events(entitlement_id,event_key,kind)
    select id,gen_random_uuid()::text,'Account '||action_name from public.entitlements where user_id=k::uuid;
   insert into sw_private.audit_logs(actor_id,action,resource,resource_id,reason)
    select auth.uid(),action_name,'access',id::text,why from public.entitlements where user_id=k::uuid;
  end if;
  return k;
 end if;
 select * into ent from public.entitlements where id=k::uuid for update;
 if not found then return public.save_before_lifecycle(section,payload,action_name);end if;
 select order_id into oid from public.order_items where id=ent.item_id;
 if action_name='verify' then
  perform sw_private.queue_access(ent.id,case when ent.status in ('active','pending') then 'grant' else 'recheck' end);
 elsif action_name='revoke' then
  update public.entitlements set status='revoked',revoke_at=null where id=ent.id;
 else
  if not exists(select from public.orders where id=oid and status in ('paid','free','partially_refunded'))
    or exists(select from sw_private.disputes where order_id=oid and status not in ('won','closed'))
    or exists(select from auth.users where id=ent.user_id and banned_until>now())
    then raise insufficient_privilege;end if;
  if action_name='extend' and ent.status in ('active','expired') and ent.expires_at is not null and coalesce(ent.revoke_at>now(),true) then
   n:=(payload->>'days')::int;
   if n is null or n not between 1 and 3650 then raise exception 'Invalid days';end if;
   update public.entitlements set status='active',expiry_override=true,expires_at=greatest(now(),expires_at)+make_interval(days=>n) where id=ent.id;
  else
   at_time:=(payload->>'effective_at')::timestamptz;
   if at_time is null or not isfinite(at_time) or at_time<=now() then raise exception 'Choose a future UTC time';end if;
   if action_name='restore' and (ent.status in ('expired','revoked','suspended') or ent.revoke_at<=now()) then
    update public.entitlements set status='active',starts_at=greatest(now(),starts_at),revoke_at=null,expiry_override=true,expires_at=at_time where id=ent.id;
   elsif ent.status='active' and (ent.revoke_at is null or ent.revoke_at>now()) and (ent.expires_at is null or ent.expires_at>now()) then
    if action_name='schedule' and ent.starts_at<=now() and (ent.expires_at is null or at_time<ent.expires_at) then
     update public.entitlements set revoke_at=at_time where id=ent.id;
    elsif action_name='deadline' then
     update public.entitlements set expires_at=at_time,expiry_override=true where id=ent.id;
    else raise insufficient_privilege;end if;
   else raise insufficient_privilege;end if;
  end if;
 end if;
 insert into sw_private.access_events(entitlement_id,event_key,kind) values(ent.id,gen_random_uuid()::text,action_name||coalesce(' · '||at_time::text,''));
 insert into sw_private.audit_logs(actor_id,action,resource,resource_id,reason) values(auth.uid(),action_name,section,k,why);
 return k;
end $$;

create function public.lifecycle_account(op text,d jsonb) returns jsonb
 language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare uid uuid:=auth.uid();result jsonb;
begin
 if uid is null or not exists(select from auth.users where id=uid and email_confirmed_at is not null and (banned_until is null or banned_until<=now())) then raise insufficient_privilege;end if;
 if op='read' then
  update sw_private.notification_jobs set read_at=now() where id=(d->>'id')::uuid and user_id=uid and medium='website' and sent_at is not null and read_at is null;
  return '{}';
 elsif op='inbox' then
  select coalesce(jsonb_agg(x),'[]') into result from (select id,body,sent_at,read_at from sw_private.notification_jobs
    where user_id=uid and medium='website' and sent_at is not null order by sent_at desc,id
    limit 21 offset greatest(0,least(100000,(d->>'offset')::int))) x;
 elsif op='access' and jsonb_array_length(d->'ids')<=20 then
  select coalesce(jsonb_object_agg(e.id,jsonb_build_object('revoke',e.revoke_at,'renewed',
    exists(select from public.entitlements r where r.renews_id=e.id and r.status in ('active','pending')),
    'membership',case when a.disconnecting then 'Disconnect pending' when a.user_id is null then 'Not linked'
    when e.status in ('expired','revoked','suspended') or e.expires_at<=now() or e.revoke_at<=now() then
      case when r.state='failed' then 'Removal failed · retrying' when r.state is distinct from 'done' then 'Removal pending'
      when exists(select from sw_private.item_channels m join sw_private.tg_access t on m.channel_id=t.channel and t.user_id=uid where m.item_id=e.item_id)
       then 'Covered by other access' else 'No active membership' end
    when e.starts_at>now() then 'Scheduled'
    when g.state='failed' then 'Delivery failed · retrying'
    when not exists(select from sw_private.item_channels m where m.item_id=e.item_id and not exists(select from sw_private.channel_memberships cm
      where cm.user_id=uid and cm.channel_id=m.channel_id and cm.status='joined')) then 'Joined'
    when e.renews_id is not null and g.state<>'done' then 'Restoration pending'
    when g.state='done' then 'Ready to join' else 'Delivery pending' end)),'{}') into result
    from public.entitlements e left join public.telegram_accounts a on a.user_id=e.user_id
    left join sw_private.fulfillment_jobs r on r.entitlement_id=e.id and r.kind='recheck'
    left join sw_private.fulfillment_jobs g on g.entitlement_id=e.id and g.kind='grant'
    where e.user_id=uid and e.id in(select value::uuid from jsonb_array_elements_text(d->'ids'));
 else raise insufficient_privilege;end if;
 return result;
end $$;

create index notice_failures on sw_private.notification_jobs(updated_at desc) where state='failed';
create index delivery_failures on sw_private.fulfillment_jobs(updated_at desc) where state='failed';
create index missed_snapshots on sw_private.access_events(created_at desc) where kind='Check expiry against snapshot';
create index gateway_errors on sw_private.gateway_orders(order_id) where check_error is not null;
create index customer_memberships on sw_private.channel_memberships(user_id,channel_id) where status='joined';
create index failed_detach on sw_private.telegram_removals(due) where last_error is not null;
create index pending_broadcasts on sw_private.broadcasts(created_at) where not done;
create index history_by_access on sw_private.audit_logs(resource,resource_id);
create function public.lifecycle_admin(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare k text:=d->>'kind';msg text:=trim(d->>'body');chs text[];hrs int[];res jsonb;rid text:=d->>'id';
 off_rows int:=greatest(0,least(coalesce((d->>'offset')::int,0),100000));
begin
 if not sw_private.allowed('automation') or length(d::text)>8000 then raise insufficient_privilege;end if;
 if op='overview' then
  select to_jsonb(a)||jsonb_build_object(
  'healthy',coalesce(a.completed>now()-interval '2 minutes',false),
  'counts',(select jsonb_build_object('Pending',count(*) filter(where state in ('queued','running')),
   'Completed',count(*) filter(where state='done' and not cancelled),'Failed',count(*) filter(where state='failed'),
   'Retrying',count(*) filter(where state='failed' or (attempts>1 and state='running')),
   'Telegram failures',count(*) filter(where state='failed' and medium='telegram')+(select count(*) from sw_private.telegram_removals where last_error is not null),
   'Notification failures',count(*) filter(where state='failed' and notice),
   'Payment checks failed',(select count(*) from sw_private.gateway_orders where check_error is not null),
   'Disconnects pending',(select count(*) from sw_private.telegram_removals),
   'Expired awaiting removal',(select count(*) from sw_private.fulfillment_jobs j join public.entitlements e on e.id=j.entitlement_id where e.status='expired' and j.kind='recheck' and j.state<>'done'),
   'Active awaiting delivery',(select count(*) from public.entitlements e join public.order_items i on i.id=e.item_id join public.orders o on o.id=i.order_id
     where e.status='active' and e.starts_at<=now() and o.fulfillment_status<>'fulfilled'))
    from (select state,attempts,cancelled,medium,true notice from sw_private.notification_jobs union all
     select state,attempts,false,'telegram',false from sw_private.fulfillment_jobs) jobs),
   'templates',(select jsonb_agg(t order by kind) from sw_private.templates t),
   'expiring',(select coalesce(jsonb_agg(x),'[]') from (select e.id,i.story_title,e.expires_at from public.entitlements e
    join public.order_items i on i.id=e.item_id where e.status='active' and e.expires_at>now() and e.expires_at<=now()+interval '7 days' order by e.expires_at limit 20) x),
   'discrepancies',(select coalesce(jsonb_agg(entitlement_id),'[]') from (select entitlement_id from sw_private.access_events
    where kind='Check expiry against snapshot' order by created_at desc limit 20) x),
   'checks',(select coalesce(jsonb_agg(order_id),'[]') from (select order_id from sw_private.gateway_orders where check_error is not null limit 20) x),
   'jobs',(select coalesce(jsonb_agg(x),'[]') from (select id,kind,user_id,medium,state,attempts,run_at,last_error,sent_at,created_at,cancelled
     from sw_private.notification_jobs where coalesce(d->>'state','')='' or state=d->>'state' order by created_at desc,id limit 31 offset off_rows) x),
   'failed',(select coalesce(jsonb_agg(x),'[]') from (select id,kind,entitlement_id,attempts,run_at,last_error from sw_private.fulfillment_jobs where state='failed' order by updated_at desc limit 30) x)
  ) into res from sw_private.automation a;
  return res;
 elsif op='template' then
  if k is null or (not exists(select from sw_private.templates where kind=k) and k!~'^custom_[a-z_]+$')
    or regexp_replace(msg,'\{(customer|story|range|duration|expiry|remaining|order|amount|message|refund)\}','','g')~'[{}]'
    or (k='reminder' and (strpos(msg,'{story}')=0 or strpos(msg,'{expiry}')=0)) then raise exception 'Check template variables';end if;
  chs:=array(select distinct jsonb_array_elements_text(d->'channels'));
  insert into sw_private.templates(kind,body,enabled,channels) values(k,msg,(d->>'enabled')::boolean,chs)
   on conflict(kind) do update set body=excluded.body,enabled=excluded.enabled,channels=excluded.channels;
 elsif op='reminders' then
  hrs:=array(select distinct value::int from jsonb_array_elements_text(d->'hours') order by 1 desc);
  if cardinality(hrs)>10 or exists(select from unnest(hrs) h where h is null or h not between 1 and 8760) then raise exception 'Invalid reminder hours';end if;
  update sw_private.automation set reminders=hrs;
 elsif op in ('test','broadcast') then
  if not exists(select from sw_private.templates where kind=k and enabled) then raise exception 'Enable template';end if;
  if op='test' then
   perform sw_private.notify_user(auth.uid(),k,gen_random_uuid()::text,null,
    '{"test":true,"story":"Sample story","range":"1–30","duration":"1 month","remaining":"24 hours","expiry":"24 Jan 2027 14:00:00 UTC","amount":"INR 149.00","refund":"INR 49.00","message":"Test announcement"}'::jsonb||jsonb_build_object('order',gen_random_uuid()));
  else
   if (k<>'announcement' and k!~'^custom_') or msg is null or length(msg) not between 1 and 1000 then raise insufficient_privilege;end if;
   insert into sw_private.broadcasts(id,kind,message) values(rid::uuid,k,msg) on conflict do nothing;
  end if;
 elsif op='retry' then
  update sw_private.notification_jobs set state='queued',run_at=now() where id=rid::uuid and state='failed';
  if not found then
   update sw_private.fulfillment_jobs set state='queued',run_at=now() where id=rid::uuid and state='failed';
   if not found then raise no_data_found;end if;
  end if;
 elsif op='reconcile' then
  perform sw_private.sweep(250);
  update sw_private.gateway_orders set next_check=now() where order_id in(select order_id from sw_private.gateway_orders where check_error is not null and next_check>now() limit 100 for update skip locked);
  update sw_private.telegram_removals set due=now() where last_error is not null and lease is null;
 else raise insufficient_privilege;end if;
 insert into sw_private.audit_logs(actor_id,action,resource,resource_id,reason) values(auth.uid(),op,'automation',coalesce(rid,k),'Admin console');
 return '{}';
end $$;
revoke all on function sw_private.notify_user(uuid,text,text,uuid,jsonb,timestamptz),sw_private.queue_access(uuid,text,timestamptz),
 sw_private.transition_access(),sw_private.notify_event(),sw_private.sweep(int),sw_private.claim_notice(uuid),
 public.admin_save(text,jsonb,text),public.lifecycle_admin(text,jsonb),public.lifecycle_account(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.admin_save(text,jsonb,text),public.lifecycle_admin(text,jsonb),public.lifecycle_account(text,jsonb) to authenticated;
commit;
