-- Isolated database only, after all migrations, the development seed and two confirmed test users.
-- Owner sets request claims, then drops privileges. All data changes roll back.
begin;
do $$
declare ids uuid[];
begin
 select array_agg(id) into ids from (select id from auth.users where email_confirmed_at is not null limit 2) u;
 if coalesce(cardinality(ids),0)<2 then raise exception 'Need two confirmed test users'; end if;
 perform set_config('request.jwt.claims',json_build_object('sub',ids[1],'role','authenticated')::text,true);
 perform set_config('test.other_id',ids[2]::text,true);
 delete from public.user_roles where user_id=any(ids);
 delete from public.wishlists where user_id=any(ids);
 insert into public.profiles(user_id,display_name) values(ids[2],'Other') on conflict do nothing;
 insert into public.wishlists(user_id,story_id) values(ids[2],'emperor');
 insert into public.support_tickets(user_id,subject,body) values(ids[2],'Case','Test request');
 insert into public.telegram_accounts(user_id,telegram_user_id) values(ids[2],5740901);
 insert into public.stories(id,slug,title,description,language,status,episodes)
 values('test-hidden','draft-story','Hidden','Draft','English','Completed',100);
 insert into public.access_plans(id,story_id,name,first_episode,last_episode,duration_unit,duration_count,selling_minor,active)
 values('hidden-plan','test-hidden','Hidden',1,10,'day',1,200,true),
 ('inactive','emperor','Inactive',1,10,'day',1,100,false),
 ('future','emperor','Future',1,10,'day',1,100,true),
 ('past','emperor','Past',1,10,'day',1,100,true);
 update public.access_plans set starts_at=now()+interval '1 day' where id='future';
 update public.access_plans set ends_at=now() where id='past';
 insert into public.site_settings(key,value) values('staff_only','true');
end $$;
set local role anon;
do $$
begin
 if exists(select from public.stories where id='test-hidden') or exists(select from public.access_plans
  where id in ('hidden-plan','inactive','past','future')) or exists(select from public.site_settings where key='staff_only')
  then raise exception 'Publication or pricing leak'; end if;
 if public.catalog_stories(array['test-hidden'])<>'[]'::jsonb or
    (public.catalog_page('{"q":"Hindi Fantasy"}')->>'total')::int<>2 or
    jsonb_array_length(public.catalog_page('{"page":2}')->'ids')<>5
  then raise exception 'Search or publication problem'; end if;
 if has_table_privilege(current_user,'public.wishlists','select,insert,update,delete') or
    has_table_privilege(current_user,'public.library_access','select') or
    has_function_privilege(current_user,'public.manage_mapping(text,uuid,boolean)','execute')
  then raise exception 'Anonymous access'; end if;
end $$;
set local role authenticated;
do $$
declare other_id uuid:=current_setting('test.other_id')::uuid; relation text;
begin
 if auth.uid() is null then raise exception 'Missing session'; end if;
 if exists(select from public.profiles where user_id=other_id) or exists(select from public.telegram_accounts where user_id=other_id)
  or exists(select from public.wishlists where user_id=other_id) or exists(select from public.support_tickets where user_id=other_id)
  then raise exception 'Cross-owner read'; end if;
 delete from public.wishlists where user_id=other_id;
 if found then raise exception 'Cross-owner delete'; end if;
 insert into public.wishlists(user_id,story_id) values(auth.uid(),'emperor');
 if not exists(select from public.saved_catalog where story_id='emperor') then raise exception 'Own read failed'; end if;
 perform public.save_profile('Policy user','initials','English',true,false);
 if not exists(select from public.notification_preferences where story_updates) then raise exception 'Preference write'; end if;
 begin
  insert into public.wishlists(user_id,story_id) values(other_id,'garud');
  raise exception 'Cross-owner insert';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.wishlists(user_id,story_id) values(auth.uid(),'test-hidden');
  raise exception 'Unpublished save';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.user_roles(user_id,role) values(auth.uid(),'administrator');
  raise exception 'Role escalation';
 exception when insufficient_privilege then null; end;
 begin
  perform public.manage_mapping('emperor-month',gen_random_uuid(),false);
  raise exception 'Unauthorized channel change';
 exception when insufficient_privilege then null; end;
 update public.profiles set display_name='unauthorized' where user_id=other_id;
 if found then raise exception 'Cross-owner profile change'; end if;
 update public.stories set title='Customer edit' where id='emperor';
 if found then raise exception 'Customer publishing'; end if;
 foreach relation in array array['user_roles','roles','orders','order_items','entitlements','telegram_accounts']
 loop
  if has_table_privilege(current_user,'public.'||relation,'insert,update,delete,truncate') then
   raise exception 'Unexpected write access to %',relation;
  end if;
 end loop;
 if has_column_privilege(current_user,'public.telegram_accounts','telegram_user_id','select') or
    has_function_privilege(current_user,'public.record_capture(uuid,text,text,text,bigint,text)','execute') or
    has_function_privilege(current_user,'public.prepare_order(uuid,uuid,text,text,text,uuid)','execute') or
    has_function_privilege(current_user,'sw_private.activate(uuid)','execute') or
    exists(select from pg_class where relnamespace='sw_private'::regnamespace and relkind='r' and relname not in ('customer_orders','story_access','gifts')
     and has_table_privilege(current_user,oid,'select,insert,update,delete'))
 then raise exception 'Private operations exposed'; end if;
end $$;
reset role;
insert into public.user_roles values(auth.uid(),'support',now());
set local role authenticated;
do $$ begin
 update public.support_tickets set status='in_progress' where user_id=current_setting('test.other_id')::uuid;
 if not found then raise exception 'Support cannot handle tickets'; end if;
 update public.access_plans set active=false where id='emperor-month';
 if found then raise exception 'Support can edit pricing'; end if;
 if exists(select from public.profiles where user_id<>auth.uid()) then raise exception 'Support profile leak'; end if;
end $$;
reset role;
update public.user_roles set role='administrator' where user_id=auth.uid();
insert into sw_private.telegram_channels(chat_id,story_id,first_episode,last_episode,enabled,permissions_verified_at)
 values(-1008888,'emperor',1,1600,true,now());
insert into sw_private.plan_channel_mappings select 'emperor-month',id from sw_private.telegram_channels where chat_id=-1008888;
set local role authenticated;
do $$ declare before_version text:=public.catalog_version(); begin
 update public.access_plans set selling_minor=12000 where id='emperor-month';
 if not found or public.catalog_version()=before_version then raise exception 'Admin price change or invalidation failed'; end if;
 if not exists(select from public.stories where id='test-hidden') then raise exception 'Admin missing drafts'; end if;
end $$;
reset role;
do $$ begin
 if not exists(select from sw_private.audit_logs where resource='access_plans' and actor_id=auth.uid() and resource_id='emperor-month') then raise exception 'Missing direct price audit'; end if;
 if exists(select from pg_tables where schemaname in ('public','sw_private') and not rowsecurity)
 then raise exception 'RLS missing'; end if;
end $$;
rollback;
