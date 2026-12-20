-- Synthetic principals only, with restricted roles and real RLS.
begin;
do $$
declare uid uuid;
begin
 select user_id into strict uid from public.profiles limit 1;
 perform set_config('request.jwt.claims',json_build_object('sub',uid,'role','authenticated')::text,true);
 if sw_private.ends_at('2024-01-31 10:00Z','month',1)<>'2024-02-29 10:00Z'::timestamptz
 or sw_private.ends_at('2025-03-29 09:00Z','hour',3)<>'2025-03-29 12:00Z'::timestamptz then raise exception 'UTC calendar';end if;
 insert into public.stories(id,slug,title,description,language,status,episodes,visibility,publish_at)
 values('next-release','next-release','Next release','Fixture','English','Completed',40,'published',now()+interval '1 day');
end $$;
set local role anon;
do $$ begin
 if exists(select from public.indexable_stories() where slug='next-release') then raise exception 'Scheduled story in sitemap';end if;
 begin perform public.account_enabled();raise exception 'Anonymous account lookup';exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
do $$ begin
 if not public.account_enabled() then raise exception 'Account disabled';end if;
 begin perform public.admin_story_page('',1,'',null,null);raise exception 'Admin search leaked';exception when insufficient_privilege then null;end;
 begin perform public.service_health();raise exception 'Operational detail leaked';exception when insufficient_privilege then null;end;
 begin perform public.worker_before_readiness('tick','{}');raise exception 'Old worker callable';exception when insufficient_privilege then null;end;
 insert into public.support_tickets(user_id,subject,body) select auth.uid(),'Help','Test' from generate_series(1,10);
 begin
  insert into public.support_tickets(user_id,subject,body) values(auth.uid(),'Help','Test');
  raise exception 'No rate limit';
 exception when raise_exception then if sqlerrm<>'Hourly ticket limit reached' then raise;end if;end;
end $$;
reset role;
update auth.users set banned_until=now()+interval '1 hour' where id=auth.uid();
set local role authenticated;
do $$ begin
 if public.account_enabled() or exists(select from public.profiles) or exists(select from public.support_tickets)
 or exists(select from public.wishlists) then raise exception 'Suspended account remains active';end if;
 begin perform public.save_profile('Changed','initials','English',true,true);raise exception 'Suspended account update';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role service_role;
do $$ begin
 if public.service_health() then raise exception 'Stale health';end if;
 perform public.lifecycle_worker('heartbeat','{}');
 if not public.service_health() then raise exception 'Missing heartbeat';end if;
end $$;
rollback;
