-- Run against an isolated test DB with two confirmed test users. All changes roll back.
begin;
do $$
declare ids uuid[];
begin
  select array_agg(id) into ids from (select id from auth.users where email_confirmed_at is not null limit 2) u;
  if coalesce(cardinality(ids),0)<2 then raise exception 'Need two confirmed test users'; end if;
  perform set_config('request.jwt.claims',json_build_object('sub',ids[1],'role','authenticated')::text,true);
  perform set_config('test.other_id',ids[2]::text,true);
  insert into public.saved_stories(user_id,story_id) values(ids[2],'policy-test');
end $$;
set local role authenticated;
do $$
declare other_id uuid:=current_setting('test.other_id')::uuid;
  relation text;
begin
  if auth.uid() is null then raise exception 'Missing session'; end if;
  if exists (select 1 from public.saved_stories where user_id=other_id) then raise exception 'Cross-owner read'; end if;
  delete from public.saved_stories where user_id=other_id;
  if found then raise exception 'Cross-owner delete'; end if;
  insert into public.saved_stories(user_id,story_id) values(auth.uid(),'policy-own');
  if not exists(select from public.saved_stories where story_id='policy-own') then raise exception 'Own read failed'; end if;
  begin
    insert into public.saved_stories(user_id,story_id) values(other_id,'policy-invalid');
    raise exception 'Cross-owner insert';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.account_roles(user_id,role) values(auth.uid(),'administrator');
    raise exception 'Role escalation';
  exception when insufficient_privilege then null;
  end;
  update public.customer_profiles set display_name='unauthorized' where user_id=other_id;
  if found then raise exception 'Cross-owner profile change'; end if;
  foreach relation in array array['account_roles','customer_orders','story_access','telegram_connections']
  loop
    if has_table_privilege(current_user,'public.'||relation,'insert,update,delete,truncate') then
      raise exception 'Unexpected write access to %',relation;
    end if;
  end loop;
  if has_column_privilege(current_user,'public.telegram_connections','telegram_user_id','select') or
     has_schema_privilege(current_user,'sw_private','usage') then raise exception 'Private data exposed'; end if;
end $$;
set local role anon;
do $$
begin
  if has_table_privilege(current_user,'public.saved_stories','select,insert,update,delete') then raise exception 'Anonymous wishlist access'; end if;
end $$;
rollback;
