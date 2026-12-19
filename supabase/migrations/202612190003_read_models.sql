begin;
-- These views use the caller's RLS permissions, including for the archived Phase 03 rows.
create view public.saved_catalog with (security_invoker=true) as select w.* from public.wishlists w join public.stories s on s.id=w.story_id where s.visibility='published';
create view public.order_history with (security_invoker=true) as
 select o.id,o.user_id,string_agg(i.story_title,', ' order by i.id) story_title,
 string_agg(i.plan_name,', ' order by i.id) plan_name,o.paid_minor,o.currency::text,o.created_at,
 o.status payment_status,o.fulfillment_status
 from public.orders o join public.order_items i on i.order_id=o.id group by o.id
 union all
 select id,user_id,story_title,plan_name,paid_paise,'INR',created_at,payment_status,fulfillment_status
 from sw_private.customer_orders;
create view public.library_access with (security_invoker=true) as
 select e.id,e.user_id,i.story_title,i.story_id::text,i.plan_name,i.first_episode,i.last_episode,
 e.created_at purchased_at,e.expires_at,i.duration_unit='lifetime' lifetime,
 case when e.status in ('revoked','suspended','expired') then e.status
      when e.expires_at<=now() or (e.status='pending' and e.activation_deadline<=now()) then 'expired'
      when e.status='pending' then 'awaiting_activation'
      when e.starts_at>now() then 'scheduled'
      else 'active' end status, e.starts_at
 from public.entitlements e join public.order_items i on i.id=e.item_id
 union all
 select id,user_id,story_title,story_id,plan_name,first_episode,last_episode,purchased_at,expires_at,false,
 case when status='active' and expires_at<=now() then 'expired' else status end,null::timestamptz from sw_private.story_access;
revoke all on public.saved_catalog,public.library_access,public.order_history from public,anon,authenticated,service_role;
grant select on public.saved_catalog,public.library_access,public.order_history to authenticated;

-- Cache keys change on editorial writes and at the last schedule boundary, including automatic expiry.
create function public.catalog_version() returns text language sql stable security definer set search_path='' as $$
 select revision::text||':'||coalesce(extract(epoch from greatest(
   (select max(starts_at) from public.access_plans where active and starts_at<=now()),
   (select max(ends_at) from public.access_plans where active and ends_at<=now()),
   (select max(starts_at) from public.bundles where active and starts_at<=now()),
   (select max(ends_at) from public.bundles where active and ends_at<=now())
 ))::text,'0') from sw_private.catalog_revision
$$;
create function public.catalog_facets() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
   'genres',array(select name from public.categories where active order by position,name limit 100),
   'languages',array(select distinct language from public.stories where visibility='published' order by language limit 100),
   'sections',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'size',size) order by position,id)
    from public.homepage_sections where active),'[]'))
$$;
-- Only the current page gets hydrated with media and plans. Always use anon for storefront reads.
create function public.catalog_stories(p_ids text[]) returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
 'id',s.id,'slug',s.slug,'title',s.title,'description',s.description,'language',s.language,
 'author',s.author,'narrator',s.narrator,'episodes',s.episodes,'status',s.status,
 'genres',array(select c.name from public.story_categories sc join public.categories c on c.id=sc.category_id
    where sc.story_id=s.id and c.active order by sc.position,c.name limit 20),
 'cover',cover.path,'alt',cover.alt,'banner',banner.path,
 'previews',coalesce((select jsonb_agg(jsonb_build_object('url',p.path,'title',p.title,'language',p.language,
     'narrator',p.narrator,'transcript',p.transcript) order by p.position,p.id)
    from public.story_previews p where p.story_id=s.id),'[]'),
 'plans',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,
   'badge',p.badge,'priceMinor',p.selling_minor,'originalMinor',p.original_minor,'currency',p.currency,
   'durationUnit',p.duration_unit,'durationCount',p.duration_count,'range',jsonb_build_object('from',p.first_episode,'to',p.last_episode))
   order by p.selling_minor,p.id) from public.access_plans p where p.story_id=s.id and p.active and
   (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>now())),'[]'))
 order by array_position(p_ids,s.id::text)),'[]')
 from public.stories s left join public.story_media cover on cover.story_id=s.id and cover.kind='cover'
 left join public.story_media banner on banner.story_id=s.id and banner.kind='banner'
 where s.visibility='published' and s.id=any(p_ids[1:30])
$$;
-- Keep short interactive page requests out of the JIT compiler even with costly RLS estimates.
create function public.catalog_page(p_query jsonb) returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
 with args as (
 select left(trim(coalesce(p_query->>'q','')),100) q,p_query->>'genre' genre,p_query->>'language' lang,
  p_query->>'status' status,p_query->>'sort' sort,p_query->>'collection' shelf,
  (p_query->>'minMinor')::bigint lo,(p_query->>'maxMinor')::bigint hi,
  greatest(1,least(coalesce((p_query->>'page')::int,1),1000000)) page,
  greatest(1,least(coalesce((p_query->>'size')::int,8),24)) n
 ), terms as materialized (
 select distinct word, '%'||replace(replace(replace(word,'!','!!'),'%','!%'),'_','!_')||'%' pattern
 from args, lateral regexp_split_to_table(lower(q),'\s+') word where word<>''
 ), matched_ids as (
 select hits.id from terms t cross join lateral (
   select id from public.stories where lower(title) like t.pattern escape '!'
   union select id from public.stories where lower(language) like t.pattern escape '!'
   union select sc.story_id from public.story_categories sc join public.categories c on c.id=sc.category_id
     where lower(c.name) like t.pattern escape '!'
 ) hits group by hits.id having count(*)=(select count(*) from terms)
 ), matches as materialized (
 select s.id,s.currency,s.created_at,s.popularity,s.trending_rank,s.featured_rank,price.amount
 from public.stories s cross join args a
 left join lateral (select min(selling_minor) amount from public.access_plans where story_id=s.id
  and (a.lo is not null or a.hi is not null or a.sort in ('low','high'))
  and active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now())) price on true
 where s.visibility='published' and (a.lang is null or s.language=a.lang) and (a.status is null or s.status=a.status)
 and (a.shelf is distinct from 'trending' or s.trending_rank is not null)
 and (a.shelf is distinct from 'featured' or s.featured_rank is not null)
 and (a.genre is null or exists(select from public.story_categories sc join public.categories c on c.id=sc.category_id
  where sc.story_id=s.id and c.name=a.genre))
 and (a.lo is null or (s.currency='INR' and price.amount>=a.lo)) and (a.hi is null or (s.currency='INR' and price.amount<=a.hi))
 and (a.q='' or s.id in (select id from matched_ids))
 ), counts as (select count(*)::int total from matches), bounds as (
 select total,greatest(1,(total+n-1)/n) pages,least(page,greatest(1,(total+n-1)/n)) current_page,n from counts,args)
 select jsonb_build_object('total',total,'pages',pages,'page',current_page,'ids',
  array(select m.id from matches m cross join args a order by
   case when a.sort in ('low','high') then (m.currency<>'INR') end,
   case when a.sort in ('low','high') then m.currency end,
   case when a.sort='low' then m.amount end asc nulls last,
   case when a.sort='high' then m.amount end desc nulls last,
   case when a.sort='recent' then m.created_at end desc,
   case when a.shelf='trending' then m.trending_rank end,
   case when a.shelf='featured' then m.featured_rank end,
   m.popularity,m.id limit bounds.n offset (bounds.current_page-1)*bounds.n))
 from bounds
$$;
create function public.related_stories(p_id text) returns text[] language sql stable security invoker set search_path='' as $$
 select array(select s.id from public.stories s where s.id<>p_id and s.visibility='published'
 order by exists(select from public.story_categories a join public.story_categories b using(category_id)
 where a.story_id=s.id and b.story_id=p_id) desc,s.featured_rank,s.popularity,s.id limit 6)
$$;
-- A partially visible bundle is never advertised as if it were complete.
create function public.catalog_bundles() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q)),'[]') from (
 select b.id,b.title,b.selling_minor price,b.currency,array_agg(p.story_id order by i.position,p.id) ids,
 sum(p.selling_minor) regular,case when count(distinct(p.duration_unit,p.duration_count))=1 then min(p.duration_unit) end unit,
 min(p.duration_count) duration from public.bundles b join public.bundle_items i on i.bundle_id=b.id
 join public.access_plans p on p.id=i.plan_id join public.stories s on s.id=p.story_id
 where b.active and (b.starts_at is null or b.starts_at<=now()) and (b.ends_at is null or b.ends_at>now())
 group by b.id having count(*) between 2 and 30 and sum(p.selling_minor)>=b.selling_minor and
 bool_and(s.visibility='published' and p.active and (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>now()))
 order by b.id limit 6) q
$$;
do $$
declare f regprocedure;
begin
 foreach f in array array['public.catalog_version()'::regprocedure,'public.catalog_facets()'::regprocedure,
 'public.catalog_stories(text[])'::regprocedure,'public.catalog_page(jsonb)'::regprocedure,
 'public.related_stories(text)'::regprocedure,'public.catalog_bundles()'::regprocedure]
 loop
  execute format('revoke execute on function %s from public,anon,authenticated,service_role',f);
  execute format('grant execute on function %s to anon,authenticated',f);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
