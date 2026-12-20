-- Only run on the isolated test cluster. Nothing in this transaction persists.
begin;
insert into public.stories(id,slug,title,description,language,status,episodes,visibility,popularity)
 select 'bench-'||n,'bench-'||n,'Listening room '||n,'Sample catalog record','English','Completed',40,'published',n from generate_series(1,3000) n;
insert into public.access_plans(id,story_id,name,first_episode,last_episode,duration_unit,duration_count,selling_minor,active)
 select 'price-'||n,'bench-'||n,'Weekly',1,40,'day',7,10000+n,true from generate_series(1,3000) n;
analyze public.stories;
analyze public.access_plans;
do $$ declare uid uuid;begin
 select id into uid from auth.users limit 1;
 insert into public.user_roles(user_id,role) values(uid,'owner') on conflict(user_id) do update set role='owner';
 perform set_config('request.jwt.claims',json_build_object('sub',uid)::text,true);
end $$;
set local role anon;
do $$ declare start_time timestamptz; q jsonb; result jsonb; begin
 foreach q in array array['{"page":250}'::jsonb,'{"page":250,"sort":"low"}','{"q":"Listening room 1234"}'] loop
 start_time:=clock_timestamp();
 result:=public.catalog_page(q);
 raise notice 'Catalog % took % ms',q,round(extract(epoch from clock_timestamp()-start_time)*1000,2);
 if (result->>'page')::int is distinct from coalesce((q->>'page')::int,1) or jsonb_array_length(result->'ids')<>(case when q?'q' then 1 else 8 end) then raise exception 'Pagination';end if;
 end loop;
end $$;
set local role authenticated;
do $$ declare start_time timestamptz:=clock_timestamp(); begin
 if jsonb_array_length(public.admin_list('stories','Listening room',100))<>21 then raise exception 'Admin pagination';end if;
 raise notice 'Full-record staff search page 100 took % ms',round(extract(epoch from clock_timestamp()-start_time)*1000,2);
 start_time:=clock_timestamp();
 if jsonb_array_length(public.admin_story_page('Listening room',100,'',null,null))<>21 then raise exception 'Fast search pagination';end if;
 raise notice 'Scoped staff search page 100 took % ms',round(extract(epoch from clock_timestamp()-start_time)*1000,2);
end $$;
rollback;
