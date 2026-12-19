begin;
alter table public.roles drop constraint roles_name_check;
alter table public.user_roles drop constraint account_roles_role_check;
insert into public.roles values ('owner'),('content'),('finance');
alter table public.stories add short_description text, add age_rating text, add seo_title text, add seo_description text,
 add trailer text check(trailer is null or trailer ~ '^/(art|storage/v1/object/public/catalog)/[a-zA-Z0-9/_-]+\.mp4$'),
 add publish_at timestamptz;
alter table public.categories add slug public.catalog_id unique,add description text,add artwork text,add featured boolean default false;
update public.categories set slug=id;
alter table public.access_plans add position int not null default 0;
alter table sw_private.audit_logs add reason text;
create table sw_private.assets(
 id uuid primary key default gen_random_uuid(),name text not null,kind text not null check(kind in ('poster','banner','audio','trailer','promotion','logo')),
 path text unique not null check(path ~ '^/(art|previews|storage/v1/object/public/catalog)/[A-Za-z0-9/_-]+\.(webp|png|jpg|jpeg|avif|mp3|ogg|m4a|mp4)$'),
 alt text,created_at timestamptz default now());
insert into sw_private.assets(name,kind,path)
 select distinct on(path) split_part(path,'/',3),case when kind='cover' then 'poster' else kind end,path
 from (select kind,path from public.story_media union all select 'audio',path from public.story_previews) x;
create table sw_private.gifts(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users,plan_id public.catalog_id not null references public.access_plans,
 story_id text not null,story_title text not null,plan_name text not null,first_episode int,last_episode int,
 created_at timestamptz default now(),expires_at timestamptz not null check(expires_at>created_at),revoked boolean default false);
alter table sw_private.gifts enable row level security;
alter table sw_private.assets enable row level security;
revoke all on sw_private.assets,sw_private.gifts from public,anon,authenticated;
grant select on sw_private.gifts to authenticated;
create policy own_gifts on sw_private.gifts for select to authenticated using(user_id=auth.uid());
alter view public.library_access rename to purchased_access;
create view public.library_access with(security_invoker=true) as select * from public.purchased_access union all
 select id,user_id,story_title,story_id,'Complimentary · '||plan_name,first_episode,last_episode,created_at,expires_at,false,
 case when revoked then 'revoked' when expires_at<=now() then 'expired' else 'active' end,created_at from sw_private.gifts;
revoke all on public.library_access from public,anon,authenticated;
grant select on public.library_access to authenticated;
alter table sw_private.coupons add per_customer int not null default 1 check(per_customer>0),
 add minimum_minor public.minor_amount default 0,add story_id public.catalog_id references public.stories,add plan_id public.catalog_id references public.access_plans,
 add campaign text;
alter table sw_private.coupon_redemptions drop constraint coupon_redemptions_pkey;
create index coupon_customer on sw_private.coupon_redemptions(coupon_id,user_id);
create function sw_private.check_coupon() returns trigger language plpgsql security definer set search_path='' as $$
declare c sw_private.coupons;
begin
 select * into strict c from sw_private.coupons where id=new.coupon_id for update;
 if (select count(*) from sw_private.coupon_redemptions where coupon_id=c.id and user_id=new.user_id)>c.per_customer
 or (select subtotal_minor from public.orders where id=new.order_id)<c.minimum_minor
 or exists(select from public.order_items where order_id=new.order_id and
 ((c.plan_id is not null and plan_id<>c.plan_id) or (c.story_id is not null and story_id<>c.story_id)))
 then raise exception 'Coupon not eligible'; end if;
 return null;
end $$;
create constraint trigger verify_coupon after insert on sw_private.coupon_redemptions deferrable initially deferred for each row execute function sw_private.check_coupon();

alter policy public_stories on public.stories using(visibility='published' and (publish_at is null or publish_at<=now()));
create index story_schedule on public.stories(publish_at);
create function sw_private.schedule_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.stories where id=new.story_id and publish_at>now()) then raise exception 'Scheduled story'; end if;
 return new;
end $$;
create trigger live_story before insert on public.order_items for each row execute function sw_private.schedule_guard();
alter function public.catalog_version() rename to base_revision;
create function public.catalog_version() returns text language sql stable set search_path='' as $$
 select public.base_revision()||':'||coalesce(max(publish_at)::text,'') from public.stories where publish_at<=now()
$$;
alter table public.bundles add offer_type text not null default 'bundle' check(offer_type in ('bundle','membership'));
drop function public.coupon_quote(text,text,bigint,uuid);
create or replace function public.coupon_quote(p_code text,p_currency text,p_minor bigint,p_user uuid,p_plan text) returns bigint
language sql stable security definer set search_path='' as $$
 select coalesce(fixed_minor,floor(p_minor::numeric*percent_bps/10000)::bigint) from sw_private.coupons c
 where active and code=p_code and currency=p_currency and (starts_at is null or starts_at<=now())
 and (ends_at is null or ends_at>now()) and (max_uses is null or
 (select count(*) from sw_private.coupon_redemptions where coupon_id=c.id)<max_uses)
 and p_minor>=coalesce(c.minimum_minor,0)
 and (select count(*) from sw_private.coupon_redemptions where coupon_id=c.id and user_id=p_user)<c.per_customer
 and exists(select from public.access_plans p where p.id=p_plan and (c.plan_id is null or c.plan_id=p.id)
 and (c.story_id is null or c.story_id=p.story_id))
$$;
revoke execute on function public.coupon_quote(text,text,bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.coupon_quote(text,text,bigint,uuid,text) to service_role;
create or replace function sw_private.bundle_visible(bid text) returns boolean language sql stable security definer set search_path='' as $$
 select count(*) between 2 and 30 and coalesce(bool_and(s.visibility='published' and coalesce(s.publish_at,now())<=now() and p.active
  and (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>now())),false)
 from public.bundle_items i join public.access_plans p on p.id=i.plan_id
 join public.stories s on s.id=i.story_id where i.bundle_id=bid
$$;
create or replace function public.catalog_bundles() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (
 select b.id,b.offer_type,b.title,b.selling_minor price,b.currency,array_agg(p.story_id order by i.position,p.id) ids,
 sum(p.selling_minor) regular,case when count(distinct(p.duration_unit,p.duration_count))=1 then min(p.duration_unit) end unit,
 min(p.duration_count) duration from public.bundles b join public.bundle_items i on i.bundle_id=b.id
 join public.access_plans p on p.id=i.plan_id join public.stories s on s.id=p.story_id
 where b.active and (b.starts_at is null or b.starts_at<=now()) and (b.ends_at is null or b.ends_at>now())
 group by b.id having count(*) between 2 and 30 and sum(p.selling_minor)>=b.selling_minor and
 bool_and(s.visibility='published' and p.active and (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>now()))
 order by b.id limit 6) q
$$;
alter function public.catalog_stories(text[]) rename to base_stories;
create function public.catalog_stories(p_ids text[]) returns jsonb language sql stable set search_path='' as $$
select coalesce(jsonb_agg((j-'plans')||jsonb_build_object('seoTitle',s.seo_title,'seoDescription',s.seo_description,
 'shortDescription',s.short_description,'rating',s.age_rating,'trailer',s.trailer,'plans',coalesce((
 select jsonb_agg(v order by p.position,p.selling_minor,p.id) from jsonb_array_elements(j->'plans') v join public.access_plans p on p.id=v->>'id'),'[]')) order by n),'[]')
 from jsonb_array_elements(public.base_stories(p_ids)) with ordinality x(j,n) join public.stories s on s.id=j->>'id'
$$;
grant execute on function public.catalog_version(),public.catalog_stories(text[]) to anon,authenticated;

-- The earlier account and catalog policies remain in use by existing clients.
create or replace function sw_private.staff(allowed text[]) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.user_roles r join auth.users u on u.id=r.user_id
 where r.user_id=auth.uid() and r.role=any(allowed) and u.email_confirmed_at is not null
 and (u.banned_until is null or u.banned_until<=now()))
$$;
create index admin_recent_stories on public.stories(created_at desc,id);
create function sw_private.audit_direct_edit() returns trigger language plpgsql security definer set search_path='' as $$
declare item jsonb:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
 insert into sw_private.audit_logs(actor_id,action,resource,resource_id)
 values(auth.uid(),lower(tg_op),tg_table_name,coalesce(item->>'id',item->>'story_id',item->>'key'));
 return null;
end $$;
revoke execute on function sw_private.audit_direct_edit() from public,anon,authenticated,service_role;
do $$
declare t text;
begin
 foreach t in array array['stories','story_categories','categories','story_media','story_previews','access_plans',
 'bundles','bundle_items','site_settings','homepage_sections','announcements','support_tickets'] loop
  execute format('create trigger audit_direct after insert or update or delete on public.%I
    for each row when (current_user = ''authenticated'' and sw_private.staff(array[''administrator'',''support'']))
    execute function sw_private.audit_direct_edit()',t);
 end loop;
end $$;

create function sw_private.allowed(section text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.user_roles r join auth.users u on u.id=r.user_id where r.user_id=auth.uid()
 and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now()) and
 (r.role='owner' or (r.role='administrator' and section<>'staff')
 or (r.role='content' and section in ('stories','categories','media','sections'))
 or (r.role='finance' and section in ('plans','orders','payments','offers','bundles','analytics','sales','bestsellers'))
 or (r.role='support' and section in ('customers','tickets','access','orders'))))
$$;
-- Role-bearing users must use audited mutations for sensitive state.
alter table sw_private.payments add method text;
create function sw_private.audit_financial() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into sw_private.audit_logs(actor_id,action,resource,resource_id)
 values(auth.uid(),case when tg_table_name='fulfillment_jobs'
 then 'Attempt '||(to_jsonb(new)->>'attempts')||' · '||new.state else tg_op end,tg_table_name,new.id::text);
 return new;
end $$;
revoke execute on function sw_private.audit_financial() from public,anon,authenticated;
create trigger payment_log after insert or update on sw_private.payments for each row execute function sw_private.audit_financial();
create trigger refund_log after insert or update on sw_private.refunds for each row execute function sw_private.audit_financial();
create trigger job_log after update of attempts,state on sw_private.fulfillment_jobs for each row execute function sw_private.audit_financial();
create view sw_private.a_stories as select s.*,
 (select path from public.story_media where story_id=s.id and kind='cover') cover,
 (select path from public.story_media where story_id=s.id and kind='banner') banner,
 (select string_agg(category_id,',' order by position) from public.story_categories where story_id=s.id) genres,
 (select string_agg(path,',' order by position) from public.story_previews where story_id=s.id) audio from public.stories s;
create view sw_private.a_plans as select p.*, case when sw_private.allowed('telegram') then (select string_agg(channel_id::text,',') from sw_private.plan_channel_mappings where plan_id=p.id) end channels from public.access_plans p;
create view sw_private.a_categories as select c.*,(select count(*) from public.story_categories where category_id=c.id) stories from public.categories c;
create view sw_private.a_media as select a.*,
 (select count(*) from public.story_media where path=a.path)+(select count(*) from public.story_previews where path=a.path)+
 (select count(*) from public.stories where trailer=a.path)+(select count(*) from public.categories where artwork=a.path)+
 (select count(*) from public.site_settings where strpos(value::text,a.path)>0) uses from sw_private.assets a;
create view sw_private.a_orders as select h.*,u.email,p.gateway,p.method,p.created_at paid_at,
 (select string_agg(state,',') from sw_private.refunds where payment_id=p.id) refund from public.order_history h join auth.users u on u.id=h.user_id
 left join sw_private.payments p on p.order_id=h.id and p.state in ('captured','refunded','partially_refunded');
create view sw_private.a_payments as select p.id,p.order_id,o.email,o.story_title,o.plan_name,p.method,p.gateway,p.transaction_id,p.amount_minor,p.currency,p.state,o.fulfillment_status,o.refund,p.created_at,p.reconciled_at from sw_private.payments p join sw_private.a_orders o on o.id=p.order_id;
create view sw_private.a_customers as select u.id,u.email,p.display_name,u.created_at,case when banned_until>now() then 'Suspended' else 'Enabled' end status,
 exists(select from public.telegram_accounts where user_id=u.id) telegram,
 (select count(*) from public.order_history where user_id=u.id and paid_minor>0) purchases,
 (select string_agg(total||' '||currency,', ') from(select sum(paid_minor)/100.0 total,currency from public.order_history where user_id=u.id group by currency) t) spending,
 (select count(*) from public.library_access where user_id=u.id and status='active') active,
 (select count(*) from public.library_access where user_id=u.id and status='expired') expired from auth.users u left join public.profiles p on p.user_id=u.id;
create view sw_private.a_access as select a.*,u.email from public.library_access a join auth.users u on u.id=a.user_id;
create view sw_private.a_staff as select u.id,u.email,coalesce(r.role,'customer') role from auth.users u left join public.user_roles r on r.user_id=u.id;
create view sw_private.a_activity as select * from sw_private.audit_logs;
create view sw_private.a_tickets as select * from public.support_tickets;
create view sw_private.a_telegram as select id,story_id,chat_id::text,first_episode,last_episode,permissions_verified_at,enabled,created_at,updated_at from sw_private.telegram_channels;
create index job_activity on sw_private.audit_logs(resource_id,created_at desc) where resource='fulfillment_jobs';
create view sw_private.a_jobs as select j.*,
 (select string_agg(to_char(created_at at time zone 'UTC','YYYY-MM-DD HH24:MI:SS')||' UTC · '||action,' / ' order by created_at desc)
 from sw_private.audit_logs where resource='fulfillment_jobs' and resource_id=j.id::text) retry_history
 from sw_private.fulfillment_jobs j;
create view sw_private.a_members as select * from sw_private.channel_memberships;
create view sw_private.a_offers as select c.*,(select count(*) from sw_private.coupon_redemptions where coupon_id=c.id) uses from sw_private.coupons c;
create view sw_private.a_bundles as select b.*,(select string_agg(plan_id,',' order by position) from public.bundle_items where bundle_id=b.id) plans from public.bundles b;
create view sw_private.a_sections as select * from public.homepage_sections;
create view sw_private.a_appearance as select key id,value from public.site_settings where key in ('design','draft');
create view sw_private.a_settings as select * from sw_private.a_appearance;
create view sw_private.a_sales as select i.story_title,i.plan_name,i.currency,count(*) sales,
 round(sum(i.price_minor::numeric*o.total_minor/o.subtotal_minor)/100,2) gross,count(i.renewal_of) renewals
 from public.order_items i join public.orders o on o.id=i.order_id where o.paid_minor>0 group by i.story_title,i.plan_name,i.currency;
create view sw_private.a_analytics as select * from sw_private.a_sales;
create view sw_private.a_bestsellers as select story_title,sum(sales) sales from sw_private.a_sales group by story_title;
create function public.admin_list(section text,q text default '',page_no int default 1,filter_value text default '',since date default null,until_day date default null)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb; sort text; state_key text;
begin
 if not sw_private.allowed(section) or section not in ('stories','plans','media','categories','orders','payments','access','customers','tickets','telegram','jobs','members','staff','activity','offers','bundles','appearance','settings','sections','analytics','bestsellers') then raise insufficient_privilege; end if;
 sort:=case when section in ('stories','plans','orders','payments','customers','activity','offers','bundles','tickets','telegram','media') then 'created_at desc,id'
 when section in ('categories','sections') then 'position,id' when section='access' then 'expires_at,id' when section='staff' then 'role desc,id'
 when section='members' then 'channel_id,user_id' when section='jobs' then 'run_at,id' when section='bestsellers' then 'sales desc,story_title' when section='analytics' then 'sales desc,story_title,plan_name,currency' else 'id' end;
 state_key:=case section when 'stories' then 'visibility' when 'payments' then 'state' when 'orders' then 'payment_status' when 'jobs' then 'state' when 'media' then 'kind' when 'plans' then 'active' else 'status' end;
 execute format('select coalesce(jsonb_agg(to_jsonb(x)),''[]'') from (select * from sw_private.%I a where
 ($1='''' or strpos(lower(to_jsonb(a)::text),lower($1))>0) and ($3='''' or to_jsonb(a)->>$4=$3)
 and ($7<>''access'' or $3<>''active'' or to_jsonb(a)->>''expires_at'' is not null) and ($5 is null or (to_jsonb(a)->>''created_at'')::date>=$5) and ($6 is null or (to_jsonb(a)->>''created_at'')::date<=$6)
 order by %s limit 21 offset $2) x','a_'||section,sort) into result using left(case when q='@upcoming' then '' else coalesce(q,'') end,120),least(100000,greatest(1,page_no)-1)*20,filter_value,state_key,since,until_day,case when q='@upcoming' then section else '' end;
 return result;
end $$;
create function public.admin_metrics(period text,days_back int,unit text) returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb;
begin
 if not sw_private.allowed('analytics') or period not in ('day','week','month') or days_back not between 1 and 366 then raise insufficient_privilege; end if;
 with paid as (select paid_minor,created_at from public.orders where currency=unit and paid_minor>0),
 daily as (select date_trunc(period,created_at)::date bucket,sum(paid_minor) amount from paid where created_at>=current_date-days_back+1 group by 1)
 select jsonb_build_object('growth',coalesce((select jsonb_agg(g order by bucket) from
 (select date_trunc(period,created_at)::date bucket,count(*) amount from auth.users where created_at>=current_date-days_back+1 group by 1) g),'[]'),
 'Gross receipts',coalesce(sum(paid_minor),0),'Today',coalesce(sum(paid_minor) filter(where created_at>=current_date),0),
 'This month',coalesce(sum(paid_minor) filter(where created_at>=date_trunc('month',now())),0),
 'Customers',(select count(*) from auth.users),'New accounts',(select count(*) from auth.users where created_at>=current_date-days_back+1),
 'Published',(select count(*) from public.stories where visibility='published' and coalesce(publish_at,now())<=now()),
 'Active',(select count(*) from public.library_access where status='active'),'Expired',(select count(*) from public.library_access where status='expired'),
 'Pending payments',(select count(*) from public.orders where status in ('pending','payment_processing')),
 'Failed jobs',(select count(*) from sw_private.fulfillment_jobs where state='failed'),
 'Payment success %',(select round(100.0*count(*) filter(where paid_minor>0)/nullif(count(*),0),1) from public.orders where status in ('paid','refunded','partially_refunded','failed')),
 'Renewal share %',(select round(100.0*count(renews_id)/nullif(count(*),0),1) from public.entitlements),
 'Coupon uses',(select count(*) from sw_private.coupon_redemptions),
 'chart',coalesce((select jsonb_agg(daily order by bucket) from daily),'[]')) into result from paid;
 return result;
end $$;
create function public.admin_save(section text, payload jsonb, action_name text default 'save') returns text
 language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 d jsonb:=jsonb_strip_nulls(payload); k text:=nullif(payload->>'id',''); target text; fields text; cols text; vals text; pairs text;
 reason text:=nullif(trim(d->>'reason'),''); who uuid:=auth.uid(); oldpath text; val text; a public.access_plans; n int; extra jsonb;
begin
 if not sw_private.allowed(section) then raise insufficient_privilege; end if;
 if action_name is null or action_name not in ('save','delete','published','draft','archived','publish','duplicate','extend','revoke','grant','suspend','restore') then raise insufficient_privilege; end if;
 if length(payload::text)>100000 or length(reason)>300 then raise exception 'Input too long'; end if;
 if section in ('customers','staff','access','tickets') and reason is null then raise exception 'A reason is required'; end if;
 if section='stories' and d ? 'audio' then
  payload:=jsonb_set(payload,'{audio}',to_jsonb(regexp_replace(trim(d->>'audio'),'\s*,\s*',',','g')));
  d:=jsonb_strip_nulls(payload);
 end if;
 if section='staff' then
  perform 1 from auth.users where id=k::uuid for update;
  if not found or k::uuid=who or exists(select from public.user_roles where user_id=k::uuid and role='owner')
    or d->>'role' not in ('administrator','content','finance','support','customer') then raise insufficient_privilege; end if;
  insert into public.user_roles(user_id,role) values(k::uuid,d->>'role') on conflict(user_id) do update set role=excluded.role;
 elsif section='customers' then
  perform 1 from auth.users where id=k::uuid for update;
  if not found or exists(select from public.user_roles where user_id=k::uuid and role<>'customer') or not sw_private.allowed('settings') then raise insufficient_privilege; end if;
  if action_name='grant' then
   select * into strict a from public.access_plans where id=d->>'plan_id' and active;
   n:=(d->>'days')::int;
   if n is null or n not between 1 and 3650 then raise exception 'Invalid duration'; end if;
   insert into sw_private.gifts(user_id,plan_id,story_id,story_title,plan_name,first_episode,last_episode,expires_at)
    select k::uuid,a.id,s.id,s.title,a.name,a.first_episode,a.last_episode,now()+make_interval(days=>n) from public.stories s where id=a.story_id;
  elsif action_name in ('suspend','restore') then
   update auth.users set banned_until=case when action_name='suspend' then now()+interval '100 years' end where id=k::uuid;
  else raise insufficient_privilege; end if;
 elsif section='access' then
  if not sw_private.allowed('settings') or action_name not in ('extend','revoke') then raise insufficient_privilege; end if;
  n:=case when action_name='extend' then (d->>'days')::int else 0 end;
  if action_name='extend' and (n is null or n not between 1 and 3650) then raise exception 'Invalid days'; end if;
  update public.entitlements set status=case when n=0 then 'revoked' else 'active' end,
   expires_at=case when n=0 then expires_at else greatest(expires_at,now())+make_interval(days=>n) end
   where id=k::uuid and (n=0 or (status in ('active','expired') and expires_at is not null));
  if found then
   insert into sw_private.fulfillment_jobs(entitlement_id,kind,run_at) select id,'recheck',case when n=0 then now() else expires_at end from public.entitlements where id=k::uuid
   on conflict(entitlement_id,kind) do update set run_at=excluded.run_at,state='queued';
  else
   update sw_private.gifts set revoked=n=0,expires_at=greatest(expires_at,now())+make_interval(days=>n) where id=k::uuid and not revoked;
   if not found then raise exception 'Access cannot be changed'; end if;
  end if;
 elsif section='tickets' then
  update public.support_tickets set status=d->>'status',response=d->>'response' where id=k::uuid;
  if not found then raise no_data_found; end if;
 elsif section in ('appearance','settings') then
  if not sw_private.allowed('settings') then raise insufficient_privilege; end if;
  k:=case when action_name='publish' then 'design' else 'draft' end;
  select jsonb_object_agg(key,value) into extra from jsonb_each(d) where key in ('logo','favicon','hero','promotion','announcement','social','contact','telegram','faq','footer','maintenance');
  if exists(select from jsonb_each_text(extra) where (key in ('telegram','social') and value !~ '^https://') or
    (key in ('logo','favicon','hero','promotion') and value !~ '^/(art|storage/v1/object/public/catalog)/[A-Za-z0-9/_-]+\.(png|jpg|webp|avif|jpeg)$')) then raise exception 'Invalid website asset or link'; end if;
  if k='design' then delete from public.site_settings where key='draft';end if;
  insert into public.site_settings(key,value,is_public) values(k,coalesce(extra,'{}'),k='design') on conflict(key) do update set value=excluded.value,is_public=excluded.is_public;
 elsif section='stories' and action_name in ('published','draft','archived') then
  update public.stories set visibility=action_name where id=k;
  if not found then raise no_data_found; end if;
 elsif section='stories' and action_name='duplicate' then
  select to_jsonb(x) into strict extra from sw_private.a_stories x where id=k;
  return public.admin_save('stories',(extra-'id'-'publish_at'-'featured_rank'-'trending_rank')||jsonb_build_object('visibility','draft','slug','copy-'||gen_random_uuid()::text,'title',left(extra->>'title',174)||' copy'),'save');
 elsif section='media' and action_name='delete' then
  delete from sw_private.assets where id=k::uuid and id in(select id from sw_private.a_media where uses=0);
  if not found then raise exception 'Asset in use'; end if;
 else
  case section
   when 'stories' then target:='public.stories';fields:='title slug description short_description language author narrator status episodes visibility featured_rank trending_rank age_rating seo_title seo_description publish_at trailer currency';
   when 'plans' then target:='public.access_plans';fields:='name story_id selling_minor original_minor renewal_minor currency duration_count duration_unit first_episode last_episode activation window_hours active starts_at ends_at badge description position';
   when 'categories' then target:='public.categories';fields:='name slug position description artwork active featured';
   when 'media' then target:='sw_private.assets';fields:='name kind path alt';select path into oldpath from sw_private.assets where id=k::uuid for update;
   when 'telegram' then target:='sw_private.telegram_channels';fields:='story_id chat_id first_episode last_episode';
   when 'offers' then target:='sw_private.coupons';fields:='code currency fixed_minor percent_bps minimum_minor story_id plan_id per_customer max_uses active starts_at ends_at campaign';
   when 'bundles' then target:='public.bundles';fields:='title offer_type selling_minor currency active starts_at ends_at';
   when 'sections' then target:='public.homepage_sections';fields:='title position size active';
   else raise insufficient_privilege;
  end case;
  if section='categories' and d->>'artwork' is not null and d->>'artwork' !~ '^/(art|storage/v1/object/public/catalog)/[a-zA-Z0-9/_-]+\.(jpg|jpeg|png|avif|webp)$' then raise exception 'Invalid artwork';end if;
  if section='offers' and d->>'plan_id' is not null and d->>'story_id' is not null and not exists(select from public.access_plans where id=d->>'plan_id' and story_id=d->>'story_id') then raise exception 'Plan belongs to another story';end if;
  if section='plans' and d->>'duration_unit'='lifetime' then payload:=payload||'{"duration_count":null}';end if;
  if section='plans' and d->>'activation'='immediate' then payload:=payload||'{"window_hours":null}';end if;
  if section='plans' and d->>'description' is null then payload:=payload||'{"description":""}';end if;
  select string_agg(quote_ident(f),','),string_agg('x.'||quote_ident(f),','),string_agg(format('%I=x.%I',f,f),',')
   into cols,vals,pairs from unnest(string_to_array(fields,' ')) f where payload ? f;
  if cols is null then raise exception 'Empty record'; end if;
  if k is null then
   execute format('insert into %s (%s) select %s from jsonb_populate_record(null::%s,$1) x returning id',target,cols,vals,target) into strict k using payload;
  else
   execute format('update %s t set %s from jsonb_populate_record(null::%s,$1) x where t.id::text=$2 returning t.id',target,pairs,target) into strict k using payload,k;
  end if;
  if section='stories' then
   foreach val in array array['cover','banner'] loop
    if payload ? val then
     delete from public.story_media where story_id=k and kind=val;
     if d->>val is not null then insert into public.story_media values(k,val,coalesce(d->>'title',''),d->>val); end if;
    end if;
   end loop;
   if payload ? 'genres' then
    delete from public.story_categories where story_id=k;
    insert into public.story_categories select k,trim(x),n1 from unnest(string_to_array(d->>'genres',',')) with ordinality t(x,n1);
   end if;
   if payload ? 'audio' then
    delete from public.story_previews where story_id=k and path<>all(coalesce(string_to_array(d->>'audio',','),'{}'));
    insert into public.story_previews(story_id,title,path,language,position)
     select k,'Preview '||n1,trim(x),d->>'language',n1 from unnest(string_to_array(d->>'audio',',')) with ordinality t(x,n1)
     on conflict(story_id,path) do update set position=excluded.position;
   end if;
  elsif section='plans' and payload ? 'channels' then
   if not sw_private.allowed('telegram') then raise insufficient_privilege;end if;
   delete from sw_private.plan_channel_mappings where plan_id=k;
   insert into sw_private.plan_channel_mappings select k,trim(x)::uuid from unnest(string_to_array(d->>'channels',',')) x;
  elsif section='bundles' then
   delete from public.bundle_items where bundle_id=k;
   insert into public.bundle_items select k,p.story_id,p.id,p.currency,n1 from unnest(string_to_array(d->>'plans',',')) with ordinality t(x,n1) join public.access_plans p on p.id=trim(x);
   get diagnostics n=row_count;
   if n not between 2 and 30 or n<>cardinality(string_to_array(d->>'plans',',')) or (select sum(p.selling_minor) from public.bundle_items b join public.access_plans p on p.id=b.plan_id where b.bundle_id=k)<(d->>'selling_minor')::bigint then raise exception 'Invalid bundle';end if;
  elsif section='media' and oldpath is not null and oldpath<>d->>'path' then
   update public.story_media set path=d->>'path' where path=oldpath;
   update public.story_previews set path=d->>'path' where path=oldpath;
   update public.stories set trailer=d->>'path' where trailer=oldpath;
   update public.categories set artwork=d->>'path' where artwork=oldpath;
   if exists(select from public.site_settings where strpos(value::text,oldpath)>0) then raise exception 'Replace site artwork first';end if;
  end if;
 end if;
 insert into sw_private.audit_logs(actor_id,action,resource,resource_id,reason) values(who,action_name,section,k,reason);
 return k;
end $$;
revoke all on all tables in schema sw_private from anon;
revoke execute on function public.admin_save(text,jsonb,text),public.admin_list(text,text,int,text,date,date),public.admin_metrics(text,int,text),sw_private.allowed(text),sw_private.check_coupon(),sw_private.schedule_guard() from public,anon,authenticated,service_role;
grant execute on function public.admin_save(text,jsonb,text),public.admin_list(text,text,int,text,date,date),public.admin_metrics(text,int,text) to authenticated;
do $$
declare v text;
begin
 for v in select viewname from pg_views where schemaname='sw_private' and left(viewname,2)='a_' loop
  execute format('revoke all on sw_private.%I from public,anon,authenticated',v);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
