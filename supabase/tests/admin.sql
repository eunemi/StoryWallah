begin;
do $$
declare u uuid; c uuid;
begin
 select id into u from auth.users where email_confirmed_at is not null limit 1;
 select id into c from auth.users where id<>u limit 1;
 delete from public.user_roles where user_id in (c,u);
 insert into public.user_roles(user_id,role) values(u,'owner');
 perform set_config('test.owner',u::text,true);
 perform set_config('test.other',c::text,true);
 perform set_config('request.jwt.claims',json_build_object('sub',u)::text,true);
end $$;
set local role authenticated;
do $$
declare s text; p text; r text; c text:=current_setting('test.other'); a text;
begin
 foreach r in array array['stories','plans','media','categories','orders','payments','access','customers','tickets','telegram','jobs','members','staff','activity','offers','bundles','appearance','settings','sections','analytics','bestsellers'] loop
  perform public.admin_list(r);
 end loop;
 perform public.admin_metrics('week',30,'INR');
 s:=public.admin_save('stories','{"title":"Admin test","slug":"admin-test","language":"English","episodes":30,"description":"Test","status":"Completed","genres":"fantasy","cover":"/art/frost.webp"}');
 perform public.admin_save('stories',jsonb_build_object('id',s,'title','Updated'));
 perform public.admin_save('stories',jsonb_build_object('id',s),'published');
 if public.catalog_stories(array[s])->0->>'title' is distinct from 'Updated' then raise exception 'Publication failure'; end if;
 perform public.admin_save('stories',jsonb_build_object('id',s),'duplicate');
 p:=public.admin_save('plans',jsonb_build_object('name','Eight hours','story_id',s,'duration_count',8,'duration_unit','hour','first_episode',1,'last_episode',30,'selling_minor',13000,'active',true));
 begin
  perform public.admin_save('plans',jsonb_build_object('id',p,'last_episode',31));raise exception 'Bad range';
 exception when check_violation then null;end;
 perform public.admin_save('stories',jsonb_build_object('id',s),'archived');
 if public.catalog_stories(array[s])<>'[]' then raise exception 'Archive failure';end if;
 perform public.admin_save('stories',jsonb_build_object('id',s),'published');
 perform public.admin_save('customers',jsonb_build_object('id',c,'plan_id',p,'days',3,'reason','test'),'grant');
 a:=public.admin_list('access',c)->0->>'id';
 perform public.admin_save('access',jsonb_build_object('id',a,'days',3,'reason','test'),'extend');
 perform public.admin_save('access',jsonb_build_object('id',a,'reason','test'),'revoke');
 perform public.admin_save('customers',jsonb_build_object('id',c,'reason','test'),'suspend');
 perform public.admin_save('customers',jsonb_build_object('id',c,'reason','test'),'restore');
 perform public.admin_save('offers','{"code":"TEST05","percent_bps":1500,"currency":"INR","active":true}');
 perform public.admin_save('bundles','{"title":"Test","offer_type":"membership","plans":"emperor-month,garud-month","selling_minor":12000,"active":true}');
 perform public.admin_save('categories','{"name":"Other category","slug":"other-category"}');
 perform public.admin_save('appearance','{"announcement":"Test"}','draft');
 perform public.admin_save('appearance','{"announcement":"Test"}','publish');
 begin
  perform public.admin_save('staff',jsonb_build_object('id',auth.uid(),'role','customer','reason','test'));raise exception 'Owner demoted';
 exception when insufficient_privilege then null; end;
 perform public.admin_save('staff',jsonb_build_object('id',c,'role','content','reason','test'));
 perform set_config('request.jwt.claims',json_build_object('sub',c)::text,true);
 perform public.admin_list('stories');
 begin perform public.admin_list('payments');raise exception 'Content reads finance';exception when insufficient_privilege then null;end;
 begin perform public.admin_save('staff',jsonb_build_object('id',c,'role','administrator','reason','test'));raise exception 'Self promotion';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if exists(select from public.site_settings where key='draft') then raise exception 'Stale draft';end if;
 update sw_private.coupons set minimum_minor=10000,plan_id='emperor-month' where code='TEST05';
 if public.coupon_quote('TEST05','INR',13000,auth.uid(),'emperor-month') is distinct from 1950
 or public.coupon_quote('TEST05','INR',9000,auth.uid(),'emperor-month') is not null
 or public.coupon_quote('TEST05','INR',13000,auth.uid(),'garud-month') is not null then raise exception 'Coupon eligibility';end if;
end $$;
update public.user_roles set role='finance' where user_id=auth.uid();
set local role authenticated;
do $$ begin
 perform public.admin_list('payments');
 begin perform public.admin_save('payments','{}');raise exception 'Fabricated payment';exception when insufficient_privilege then null;end;
 begin perform public.admin_list('telegram');raise exception 'Private channel leak';exception when insufficient_privilege then null;end;
end $$;
reset role;
delete from public.user_roles where user_id=auth.uid();
set local role authenticated;
do $$ begin
 begin perform public.admin_list('stories');raise exception 'Customer accessed dashboard';exception when insufficient_privilege then null;end;
end $$;
rollback;
