begin;
set local timezone='UTC';

-- An already-issued access token may outlive an account suspension.
create function public.account_enabled() returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select from auth.users where id=auth.uid() and email_confirmed_at is not null
   and (banned_until is null or banned_until<=now()))
$$;
revoke all on function public.account_enabled() from public,anon,authenticated,service_role;
grant execute on function public.account_enabled() to authenticated;
do $$ declare relation text;
begin
 foreach relation in array array['public.profiles','public.notification_preferences','public.wishlists',
  'public.user_roles','public.telegram_accounts','public.orders','public.order_items','public.entitlements',
  'public.support_tickets','sw_private.customer_orders','sw_private.story_access','sw_private.gifts']
 loop
  execute format('create policy enabled_customer on %s as restrictive for all to authenticated
    using ((select public.account_enabled())) with check ((select public.account_enabled()))',relation);
 end loop;
end $$;

-- Keep definer-based private reads subject to the same account check.
alter function public.my_avatar() rename to avatar_before_readiness;
alter function public.payment_summary(uuid) rename to summary_before_readiness;
revoke all on function public.avatar_before_readiness(),public.summary_before_readiness(uuid) from public,anon,authenticated,service_role;
create function public.my_avatar() returns text language sql stable security definer set search_path='' as $$
 select case when public.account_enabled() then public.avatar_before_readiness() end
$$;
create function public.payment_summary(oid uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select case when public.account_enabled() then public.summary_before_readiness(oid) end
$$;
revoke all on function public.my_avatar(),public.payment_summary(uuid) from public,anon,authenticated,service_role;
grant execute on function public.my_avatar(),public.payment_summary(uuid) to authenticated;

-- Enforce the ticket limit in the database so direct Data API writes share the budget.
create function sw_private.ticket_budget() returns trigger language plpgsql security definer set search_path='' as $$
declare total int;
begin
 insert into sw_private.checkout_limits as rate(actor) values(new.user_id||':tickets')
  on conflict(actor) do update set
   hits=case when rate.window_start<=now()-interval '1 hour' then 1 else rate.hits+1 end,
   window_start=case when rate.window_start<=now()-interval '1 hour' then now() else rate.window_start end
  returning hits into total;
 if total>10 then raise exception 'Hourly ticket limit reached' using errcode='P0001';end if;
 return new;
end $$;
revoke all on function sw_private.ticket_budget() from public,anon,authenticated,service_role;
create trigger ticket_budget before insert on public.support_tickets for each row execute function sw_private.ticket_budget();
create index if not exists throttle_cleanup on sw_private.checkout_limits(window_start);
create index if not exists open_activation on public.entitlements(user_id,starts_at) where status in ('active','pending');
create index if not exists due_notice_order on sw_private.notification_jobs(run_at,id) where state in ('queued','failed');

-- Materialize only the selected IDs before expanding media, tracks and categories.
-- Keep the original full-record filter available for searches across nested data.
create function public.admin_story_page(q text,page_no int,filter_value text,since date,until_day date)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare result jsonb; term text:=lower(left(trim(coalesce(q,'')),120));
begin
 if not sw_private.allowed('stories') then raise insufficient_privilege;end if;
 with selected as materialized (
  select id from public.stories s where (term='' or strpos(lower(title),term)>0 or strpos(lower(s.id),term)>0
   or strpos(lower(slug),term)>0 or strpos(lower(author),term)>0 or strpos(lower(narrator),term)>0)
  and (coalesce(filter_value,'')='' or visibility=filter_value)
  and (since is null or created_at>=since) and (until_day is null or created_at<until_day+1)
  order by created_at desc,id limit 21 offset least(100000,greatest(1,page_no)-1)*20
 )
 select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc,a.id),'[]') into result
 from selected join sw_private.a_stories a using(id);
 return result;
end $$;
revoke all on function public.admin_story_page(text,int,text,date,date) from public,anon,authenticated,service_role;
grant execute on function public.admin_story_page(text,int,text,date,date) to authenticated;

-- The sitemap contains published slugs only, independent of staff sessions.
create function public.indexable_stories(after_slug text default '') returns table(slug text)
 language sql stable security invoker set search_path='' as $$
 select s.slug::text from public.stories s where s.visibility='published' and (s.publish_at is null or s.publish_at<=now())
 and s.slug>left(coalesce(after_slug,''),80) order by s.slug limit 500
$$;
revoke all on function public.indexable_stories(text) from public,anon,authenticated,service_role;
grant execute on function public.indexable_stories(text) to anon,authenticated;

-- Independent probes can verify the database and worker without reading job or customer data.
create function public.service_health() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select completed>now()-interval '2 minutes' from sw_private.automation),false)
$$;
revoke all on function public.service_health() from public,anon,authenticated,service_role;
grant execute on function public.service_health() to service_role;

-- Release abandoned reservations even when nobody opens a cart.
alter function public.lifecycle_worker(text,jsonb) rename to worker_before_readiness;
revoke all on function public.worker_before_readiness(text,jsonb) from public,anon,authenticated,service_role;
create function public.lifecycle_worker(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if op='tick' then
  update public.orders set status='cancelled',fulfillment_status='cancelled'
   where id in(select id from public.orders where status='pending' and expires_at<=now()
    order by expires_at limit 250 for update skip locked);
  delete from sw_private.checkout_limits where actor in(select actor from sw_private.checkout_limits
    where window_start<now()-interval '2 days' order by window_start limit 250 for update skip locked);
 end if;
 return public.worker_before_readiness(op,d);
end $$;
revoke all on function public.lifecycle_worker(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.lifecycle_worker(text,jsonb) to service_role;
commit;
