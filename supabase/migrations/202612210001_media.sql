begin;
-- Objects are accessible only through scoped signed URLs. No browser storage grants.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
('sw-media','sw-media',false,52428800,array['image/jpeg','image/png','image/webp','image/avif','audio/mpeg','audio/mp4','audio/wav','audio/ogg','video/mp4','video/webm']),
('sw-avatars','sw-avatars',false,2097152,array['image/webp']);
create policy sw_signed_only on storage.objects as restrictive for all to anon,authenticated
 using(bucket_id not in ('sw-media','sw-avatars')) with check(bucket_id not in ('sw-media','sw-avatars'));

alter table sw_private.assets drop constraint assets_kind_check,drop constraint assets_path_check,
 add check(kind in ('poster','banner','audio','trailer','promotion','logo','category','favicon','thumbnail')),
 add check(path ~ '^/(art|previews|storage/v1/object/public/catalog)/[A-Za-z0-9/_-]+\.(webp|png|jpg|jpeg|avif|mp3|ogg|m4a|wav|webm|mp4)$'),
 add bytes bigint,add duration numeric,add mime text;
alter table public.story_previews drop constraint story_previews_path_check,
 add check(path ~ '^/(previews|storage/v1/object/public/catalog)/[A-Za-z0-9/_-]+\.(mp3|ogg|m4a|wav)$'),
 add shown boolean not null default true,add episode int check(episode>0),add description text check(length(description)<=2000),
 add seconds numeric check(seconds>0 and seconds<=86400),add free_episode boolean not null default false;
alter policy public_previews on public.story_previews using(shown and exists(select from public.stories where id=story_id));
alter table public.stories drop constraint stories_trailer_check,
 add check(trailer is null or trailer ~ '^/(art|storage/v1/object/public/catalog)/[A-Za-z0-9/_-]+\.(mp4|webm)$'),
 add trailer_title text check(length(trailer_title)<=180),add trailer_description text check(length(trailer_description)<=2000),
 add thumbnail text check(thumbnail ~ '^/(art|storage/v1/object/public/catalog)/[A-Za-z0-9/_-]+\.(png|webp|jpg|jpeg|avif)$'),
 add placement text not null default 'story' check(placement in ('hidden','story','home','both'));
create table sw_private.external_video(story_id public.catalog_id primary key references public.stories on delete cascade,
 link text not null check(link ~ '^https://(www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{11}|youtu\.be/[A-Za-z0-9_-]{11}|vimeo\.com/[0-9]{5,12})$'));
create table sw_private.uploads(
 id uuid primary key default gen_random_uuid(), actor uuid references auth.users on delete set null,
 kind text not null,name text not null,mime text not null,bytes bigint not null,path text unique not null,
 state text not null default 'pending' check(state in ('pending','checking','ready','trash','cleaning')),
 created_at timestamptz not null default now(),touched timestamptz not null default now());
create index upload_rate on sw_private.uploads(actor,created_at);
create index upload_gc on sw_private.uploads(state,touched);
create unique index current_avatar on sw_private.uploads(actor) where kind='avatar' and state='ready';
create table sw_private.upload_limits(kind text primary key,mb int not null check(mb between 1 and 50));
insert into sw_private.upload_limits values ('image',10),('audio',30),('video',50);
alter table sw_private.external_video enable row level security;
alter table sw_private.uploads enable row level security;
alter table sw_private.upload_limits enable row level security;
revoke all on sw_private.external_video,sw_private.uploads,sw_private.upload_limits from public,anon,authenticated;
create or replace view sw_private.a_media as select a.id,a.name,a.kind,a.path,a.alt,a.created_at,
 (select count(*) from public.story_media where path=a.path)+(select count(*) from public.story_previews where path=a.path)+
 (select count(*) from public.stories where trailer=a.path or thumbnail=a.path)+(select count(*) from public.categories where artwork=a.path)+
 (select count(*) from public.site_settings where strpos(value::text,a.path)>0) uses,a.bytes,a.duration,a.mime,
 (select string_agg(distinct title,', ') from public.stories s where s.trailer=a.path or s.thumbnail=a.path or exists(select from public.story_media where story_id=s.id and path=a.path) or exists(select from public.story_previews where story_id=s.id and path=a.path)) stories
 from sw_private.assets a;
create or replace view sw_private.a_stories as select s.id,s.slug,s.title,s.description,s.language,s.author,s.narrator,s.episodes,s.status,s.visibility,s.featured_rank,s.trending_rank,s.popularity,s.currency,s.created_at,s.updated_at,s.short_description,s.age_rating,s.seo_title,s.seo_description,s.trailer,s.publish_at,
 (select path from public.story_media where story_id=s.id and kind='cover') cover,
 (select path from public.story_media where story_id=s.id and kind='banner') banner,
 (select string_agg(category_id,',' order by position) from public.story_categories where story_id=s.id) genres,
 (select string_agg(path,',' order by position) from public.story_previews where story_id=s.id) audio,
 s.trailer_title,s.trailer_description,s.thumbnail,s.placement,
 (select link from sw_private.external_video where story_id=s.id) external_url,
 (select jsonb_object_agg(path,jsonb_build_object('title',title,'description',description,'episode',episode,'shown',shown,'seconds',seconds,'free_episode',free_episode))::text from public.story_previews where story_id=s.id) track_info
 from public.stories s;

create function public.media_summary() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not sw_private.allowed('media') then raise insufficient_privilege;end if;
 return jsonb_build_object('limits',(select jsonb_object_agg(kind,mb) from sw_private.upload_limits),
 'count',(select count(bytes) from sw_private.assets),'bytes',(select coalesce(sum(bytes),0) from sw_private.assets),
 'types',(select jsonb_object_agg(kind,n) from (select kind,count(bytes) n from sw_private.assets where bytes is not null group by kind) t),
 'largest',(select jsonb_agg(t) from (select name,bytes from sw_private.assets where bytes is not null order by bytes desc limit 5)t),
 'recent',(select jsonb_agg(t) from (select name,bytes from sw_private.assets where bytes is not null order by created_at desc limit 5)t),
 'unused',(select jsonb_agg(t) from (select name,bytes from sw_private.a_media where uses=0 and bytes is not null order by created_at limit 10)t));
end $$;
create function public.media_limits(vals jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if not sw_private.allowed('settings') then raise insufficient_privilege;end if;
 update sw_private.upload_limits set mb=(vals->>kind)::int;
 if exists(select from sw_private.upload_limits where kind='image' and mb>15) then raise exception 'Image limit is 15 MiB';end if;
 insert into sw_private.audit_logs(actor_id,action,resource) values(auth.uid(),'limits','media');
end $$;
create function public.my_avatar() returns text language sql stable security definer set search_path='' as $$
 select path from sw_private.uploads where actor=auth.uid() and kind='avatar' and state='ready'
$$;
create function public.remove_avatar() returns void language sql security definer set search_path='' as $$
 update sw_private.uploads set state='trash',touched=now() where actor=auth.uid() and kind='avatar' and state='ready'
$$;
-- Only the backend can reserve paths and promote verified objects.
create function public.media_task(op text,who uuid,data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u sw_private.uploads; k text:=data->>'kind'; amount bigint; lim int; dest text; staff boolean; asset uuid; ext text;
begin
 if op='sweep' then
  with batch as (select id from sw_private.uploads where
    (state in ('pending','checking') and created_at<now()-interval '26 hours') or
    (state='trash' and created_at<now()-interval '26 hours') or
    (state='cleaning' and touched<now()-interval '15 minutes') or (actor is null and kind='avatar' and state='ready')
    limit 40 for update skip locked),
   changed as (update sw_private.uploads set state='cleaning',touched=now() where id in(select id from batch) returning id,path,kind)
   select coalesce(jsonb_agg(changed),'[]') into data from changed;
  return data;
 elsif op='cleaned' then
  delete from sw_private.uploads where id=(data->>'id')::uuid and state='cleaning';return 'true';
 end if;
 select exists(select from public.user_roles r join auth.users a on a.id=r.user_id where a.id=who and (a.banned_until is null or a.banned_until<=now()) and a.email_confirmed_at is not null and r.role in ('owner','administrator','content')) into staff;
 if op='read' then
  select * into u from sw_private.uploads where path=data->>'path' and state='ready';
  if not found then return null;end if;
  if u.kind='avatar' then
   if who is null or u.actor is distinct from who then return null;end if;
  elsif not staff and not (
   exists(select from public.stories s where visibility='published' and coalesce(publish_at,now())<=now() and
     ((placement<>'hidden' and (trailer=u.path or thumbnail=u.path)) or exists(select from public.story_media where story_id=s.id and path=u.path)
       or exists(select from public.story_previews where story_id=s.id and path=u.path and shown)))
   or exists(select from public.categories where active and artwork=u.path)
   or exists(select from public.site_settings where key='design' and is_public and u.path in(value->>'logo',value->>'hero',value->>'favicon',value->>'promotion'))
  ) then return null;end if;
  return to_jsonb(u.kind);
 end if;
 perform 1 from auth.users where id=who and email_confirmed_at is not null and (banned_until is null or banned_until<=now()) for update;
 if not found then raise insufficient_privilege;end if;
 if op='reserve' then
  if k<>'avatar' and not staff then raise insufficient_privilege;end if;
  if (select count(*) from sw_private.uploads where actor=who and created_at>now()-interval '1 hour')>=(case when staff then 100 else 8 end) then raise exception 'Hourly upload limit reached';end if;
  amount:=(data->>'bytes')::bigint;
  select mb into lim from sw_private.upload_limits where kind=split_part(data->>'mime','/',1);
  if k='avatar' then lim:=2;end if;
  if lim is null or amount not between 1 and lim*1048576 then raise exception 'File exceeds configured limit';end if;
  ext:=data->>'ext';
  if ext !~ '^(webp|png|jpeg|avif|mp3|m4a|ogg|wav|mp4|webm)$' then raise insufficient_privilege;end if;
  dest:=case when k='audio' then '/previews/' else '/art/' end||'uploads/'||gen_random_uuid()::text||'.'||ext;
  insert into sw_private.uploads(actor,kind,name,mime,bytes,path) values(who,k,left(data->>'name',180),data->>'mime',amount,dest) returning * into u;
  return to_jsonb(u);
 end if;
 select * into strict u from sw_private.uploads where id=(data->>'id')::uuid and actor=who and state=(case when op='inspect' then 'pending' else 'checking' end) and created_at>now()-interval '2 hours' for update;
 if u.kind<>'avatar' and not staff then raise insufficient_privilege;end if;
 if op='inspect' then update sw_private.uploads set state='checking' where id=u.id;return to_jsonb(u);end if;
 if op='finish' then
  if u.kind='avatar' then
   update sw_private.uploads set state='trash',touched=now() where actor=who and kind='avatar' and state='ready';
  else
   insert into sw_private.assets(name,kind,path,bytes,mime,duration,alt) values(u.name,u.kind,u.path,u.bytes,u.mime,(data->>'seconds')::numeric,left(data->>'alt',250)) returning id into asset;
   insert into sw_private.audit_logs(actor_id,action,resource,resource_id) values(who,'upload','media',asset::text);
  end if;
  update sw_private.uploads set state='ready',touched=now() where id=u.id;
  return jsonb_build_object('id',asset,'path',u.path);
 end if;
 raise insufficient_privilege;
end $$;

-- Enforce integrity even on writes through the older catalog policies.
create function sw_private.check_reference() returns trigger language plpgsql security definer set search_path='' as $$
declare p text; item jsonb:=to_jsonb(new);
begin
 foreach p in array array[item->>'path',item->>'trailer',item->>'thumbnail',item->>'artwork',
  item#>>'{value,logo}',item#>>'{value,hero}',item#>>'{value,promotion}',item#>>'{value,favicon}'] loop
  if p like '/art/uploads/%' or p like '/previews/uploads/%' then
   perform 1 from sw_private.assets where path=p and bytes is not null for key share;
   if not found then raise exception 'Select an existing verified upload';end if;
  end if;
 end loop;
 return new;
end $$;
do $$ declare t text;begin
 foreach t in array array['story_previews','story_media','stories','categories','site_settings'] loop
 execute format('create trigger verified_media before insert or update on public.%I for each row execute function sw_private.check_reference()',t);
 end loop;
end $$;

alter function public.admin_save(text,jsonb,text) rename to save_v5;
revoke execute on function public.save_v5(text,jsonb,text) from public,anon,authenticated,service_role;
create function public.admin_save(section text,payload jsonb,action_name text default 'save') returns text
language plpgsql security definer set search_path='' as $$
declare k text; original sw_private.assets; replacement sw_private.assets; info jsonb; track record; meta jsonb;
begin
 if not sw_private.allowed(section) then raise insufficient_privilege;end if;
 if section='media' then
  if payload->>'id' is null then
   if payload->>'path' like '/art/uploads/%' or payload->>'path' like '/previews/uploads/%' then raise insufficient_privilege;end if;
  else
   select * into strict original from sw_private.assets where id=(payload->>'id')::uuid for update;
   if action_name='replace' then
    select * into strict replacement from sw_private.assets where id=(payload->>'replacement')::uuid and bytes is not null and kind=original.kind and id<>original.id for update;
    update public.story_media set path=replacement.path,alt=coalesce(replacement.alt,alt) where path=original.path;
    update public.story_previews set path=replacement.path,seconds=replacement.duration where path=original.path;
    update public.stories set trailer=replacement.path where trailer=original.path;
    update public.stories set thumbnail=replacement.path where thumbnail=original.path;
    update public.categories set artwork=replacement.path where artwork=original.path;
    if not sw_private.allowed('settings') and exists(select from public.site_settings where strpos(value::text,original.path)>0) then raise insufficient_privilege;end if;
    update public.site_settings set value=replace(value::text,to_jsonb(original.path)::text,to_jsonb(replacement.path)::text)::jsonb where key in ('design','draft') and strpos(value::text,original.path)>0;
    action_name:='delete';
    insert into sw_private.audit_logs(actor_id,resource,resource_id,action) values(auth.uid(),'media',replacement.id::text,'replace');
   end if;
   if action_name='delete' then
    update sw_private.uploads set state='trash',touched=now() where path=original.path;
   elsif (payload ? 'path' and payload->>'path' is distinct from original.path) or (payload ? 'kind' and payload->>'kind' is distinct from original.kind) then
    raise exception 'Use Replace to change a file';
   end if;
  end if;
 end if;
 if section='stories' and action_name='save' and payload->>'id' is not null and not payload?'language' then
  payload:=payload||jsonb_build_object('language',(select language from public.stories where id=payload->>'id' for update));
 end if;
 k:=public.save_v5(section,payload,action_name);
 if section='media' then
  update public.story_media m set alt=coalesce(a.alt,'') from sw_private.assets a where a.id=k::uuid and m.path=a.path and a.alt is not null;
 elsif section='stories' and action_name='save' then
  update public.stories set
   trailer_title=case when payload?'trailer_title' then payload->>'trailer_title' else trailer_title end,
   trailer_description=case when payload?'trailer_description' then payload->>'trailer_description' else trailer_description end,
   thumbnail=case when payload?'thumbnail' then payload->>'thumbnail' else thumbnail end,
   placement=coalesce(payload->>'placement',placement) where id=k;
  if payload?'external_url' then
   delete from sw_private.external_video where story_id=k;
   if nullif(payload->>'external_url','') is not null then
    insert into sw_private.external_video values(k,payload->>'external_url');
   end if;
  end if;
  if exists(select from public.stories s join sw_private.external_video v on v.story_id=s.id where id=k and trailer is not null) then raise exception 'Choose either a video file or an external URL';end if;
  update public.story_media m set alt=a.alt from sw_private.assets a where m.story_id=k and a.path=m.path and nullif(a.alt,'') is not null;
  info:=(payload->>'track_info')::jsonb;
  for track in select * from public.story_previews where story_id=k loop
   meta:=info->track.path;
   if meta is not null then
    if length(meta->>'title')>180 or (meta->>'episode')::int>(select episodes from public.stories where id=k) then raise exception 'Check audio title and episode';end if;
    update public.story_previews set title=coalesce(nullif(trim(meta->>'title'),''),title),description=meta->>'description',
     episode=(meta->>'episode')::int,shown=coalesce((meta->>'shown')::boolean,true),free_episode=coalesce((meta->>'free_episode')::boolean,false),
     seconds=coalesce((meta->>'seconds')::numeric,(select duration from sw_private.assets where path=track.path))
     where id=track.id;
   end if;
  end loop;
 end if;
 return k;
end $$;

create function public.video_link(story text) returns text language sql stable security definer set search_path='' as $$
 select link from sw_private.external_video v join public.stories s on s.id=v.story_id
 where s.id=story and s.visibility='published' and coalesce(s.publish_at,now())<=now() and placement<>'hidden'
$$;
alter function public.catalog_stories(text[]) rename to stories_v5;
create function public.catalog_stories(p_ids text[]) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(j||jsonb_build_object(
 'trailer',case when s.placement<>'hidden' then coalesce(s.trailer,public.video_link(s.id)) end,
 'trailerTitle',s.trailer_title,'trailerDescription',s.trailer_description,'thumbnail',s.thumbnail,'placement',s.placement,
 'previews',coalesce((select jsonb_agg(jsonb_build_object('url',p.path,'title',p.title,'language',p.language,'narrator',p.narrator,
 'transcript',p.transcript,'description',p.description,'episode',p.episode,'seconds',p.seconds,'freeEpisode',p.free_episode) order by p.position,p.id)
 from public.story_previews p where p.story_id=s.id and p.shown),'[]')) order by n),'[]')
 from jsonb_array_elements(public.stories_v5(p_ids)) with ordinality x(j,n) join public.stories s on s.id=j->>'id'
$$;

revoke all on function public.media_task(text,uuid,jsonb),public.media_limits(jsonb),public.media_summary(),public.admin_save(text,jsonb,text),public.my_avatar(),public.remove_avatar(),sw_private.check_reference(),public.video_link(text) from public,anon,authenticated,service_role;
grant execute on function public.media_task(text,uuid,jsonb) to service_role;
grant execute on function public.media_limits(jsonb),public.media_summary(),public.admin_save(text,jsonb,text),public.my_avatar(),public.remove_avatar() to authenticated;
grant execute on function public.catalog_stories(text[]),public.video_link(text) to anon,authenticated;
create function public.story_preview(story text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not sw_private.allowed('stories') then raise insufficient_privilege;end if;
 return (select to_jsonb(s)||jsonb_build_object(
 'genres',array(select c.name from public.story_categories sc join public.categories c on c.id=sc.category_id where sc.story_id=s.id order by sc.position),
 'trailer',coalesce(s.trailer,s.external_url),'trailerTitle',s.trailer_title,'trailerDescription',s.trailer_description,
 'previews',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('url',p.path,'freeEpisode',p.free_episode) order by p.position) from public.story_previews p where p.story_id=s.id and p.shown),'[]'),
 'plans',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'description',description,'badge',badge,'currency',currency,
 'priceMinor',selling_minor,'originalMinor',original_minor,'durationUnit',duration_unit,'durationCount',duration_count,
 'range',jsonb_build_object('from',first_episode,'to',last_episode)) order by position)
 from public.access_plans where story_id=s.id and active),'[]')) from sw_private.a_stories s where s.id=story);
end $$;
revoke all on function public.story_preview(text) from public,anon,service_role;
grant execute on function public.story_preview(text) to authenticated;
notify pgrst,'reload schema';
commit;
