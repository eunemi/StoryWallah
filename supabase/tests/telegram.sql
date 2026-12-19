begin;
do $$
declare u uuid;v uuid; a jsonb; b jsonb; c jsonb; d jsonb; q jsonb; oid uuid; job jsonb; t uuid; i int; chan uuid; e uuid;
begin
 select id into u from auth.users limit 1;
 select id into v from auth.users where id<>u limit 1;
 insert into public.user_roles(user_id,role) values(u,'owner') on conflict(user_id) do update set role='owner';
 perform set_config('request.jwt.claims',json_build_object('sub',u)::text,true);
 delete from sw_private.plan_channel_mappings where plan_id='emperor-month';
 begin perform public.admin_save('plans','{"id":"emperor-month","active":true}');
 raise exception 'Unmapped publication';exception when others then if sqlerrm not like 'Verify and enable%' then raise;end if;end;
 for i in 1..3 loop
 insert into sw_private.telegram_channels(chat_id,story_id,first_episode,last_episode)
 values(-10000-i,'emperor',1+(i-1)*500,case when i=3 then 1600 else i*500 end) returning id into chan;
 begin perform public.telegram_service('verify',jsonb_build_object('user',v,'channel',chan));raise exception 'Channel privilege';exception when insufficient_privilege then null;end;
 perform public.telegram_service('verify',jsonb_build_object('user',u,'channel',chan));
 insert into sw_private.plan_channel_mappings values('emperor-month',chan);
 end loop;
 perform public.admin_save('plans','{"id":"emperor-month","active":true}');
 insert into public.access_plans(id,story_id,name,first_episode,last_episode,duration_unit,duration_count,selling_minor,active)
 values('partial9','emperor','First 500',1,500,'day',5,1000,true);
 insert into sw_private.plan_channel_mappings select 'partial9',id from sw_private.telegram_channels where chat_id=-10001;
 begin insert into sw_private.plan_channel_mappings values('partial9',chan);raise exception 'Overbroad mapping';exception when check_violation then null;end;
 q:=public.cart_service(v,null,'add','{"entry":{"kind":"plan","id":"partial9"}}','ip')->'quote';
 oid:=(public.cart_service(v,null,'place',jsonb_build_object('revision',q->>'revision','review',q->>'review','accepted',true),'ip')->>'order')::uuid;
 if (select array_agg(c.chat_id) from public.order_items i join sw_private.item_channels m on m.item_id=i.id join sw_private.telegram_channels c on c.id=m.channel_id where i.order_id=oid) is distinct from array[-10001::bigint] then raise exception 'Partial purchase';end if;
 if not sw_private.covered('emperor-month') then raise exception 'Range coverage';end if;
 update public.access_plans set activation='first_join' where id='emperor-month';
 q:=public.cart_service(u,null,'add','{"entry":{"kind":"plan","id":"emperor-month"}}','ip')->'quote';
 oid:=(public.cart_service(u,null,'place',jsonb_build_object('revision',q->>'revision','review',q->>'review','accepted',true),'ip')->>'order')::uuid;
 perform public.record_capture(oid,'test','tg9','tg9',13000,'INR');
 t:=gen_random_uuid();
 job:=public.telegram_service('work',jsonb_build_object('lease',t));
 if job->>'tid' is not null or jsonb_array_length(job->'chats')<>3 then raise exception 'Unlinked delivery';end if;
 perform public.telegram_service('finish',jsonb_build_object('lease',t));
 a:=jsonb_build_object('user',u,'browser','private','hash',repeat('ab',32));
 perform public.telegram_service('begin',a);
 b:=jsonb_build_object('tid',123456789101,'name','Fixture','hash',repeat('ab',32));
 if public.telegram_service('claim_link',b)->>'ok' is distinct from 'true' or public.telegram_service('claim_link',b)->>'ok' is distinct from 'false' then raise exception 'Token consumption';end if;
 c:=public.telegram_service('review',a);
 if (c->>'candidate')::bigint is distinct from 123456789101 or exists(select from public.telegram_accounts where user_id=u) then raise exception 'Unconfirmed link';end if;
 a:=a||jsonb_build_object('challenge',c->>'challenge');
 begin perform public.telegram_service('confirm',a||'{"browser":"wrong"}');raise exception 'Wrong session';exception when insufficient_privilege then null;end;
 perform public.telegram_service('confirm',a);
 begin perform public.telegram_service('confirm',a);raise exception 'Replay';exception when insufficient_privilege then null;end;
 if jsonb_array_length(public.telegram_service('links',a)->'items')<>3 or jsonb_array_length(public.telegram_service('stories',b||'{"filter":"expiry","offset":0}')->'items')<>1 then raise exception 'My access';end if;
 t:=gen_random_uuid();
 job:=public.telegram_service('work',jsonb_build_object('lease',t));
 e:=(job->>'eid')::uuid;
 if e is null or job->>'tid' is null then raise exception 'Resume %',job;end if;
 for i in 1..3 loop
 d:=b||jsonb_build_object('chat',-10000-i,'eid',e,'hash',repeat('af',31)||'0'||i,'expiry',extract(epoch from now())::bigint+900);
 if public.telegram_service('inspect',d)->>'eligible' is distinct from 'true' then raise exception 'Eligible';end if;
 perform public.telegram_service('issue',d);
 perform public.telegram_service('sent',d);
 if public.telegram_service('authorize',d||'{"tid":999}')?'eid' or public.telegram_service('authorize',d||'{"chat":-10090}')?'eid' then raise exception 'Forwarded link';end if;
 update auth.users set banned_until=now()+interval '1 hour' where id=u;
 if public.telegram_service('authorize',d)?'eid' then raise exception 'Suspended';end if;
 update auth.users set banned_until=null where id=u;
 if public.telegram_service('authorize',d)->>'eid' is distinct from e::text then raise exception 'Authorization';end if;
 perform public.telegram_service('member',d||'{"status":"joined"}');
 if public.telegram_service('authorize',d)?'eid' then raise exception 'Invite replay';end if;
 if i<3 and (select fulfillment_status from public.orders where id=oid)='fulfilled' then raise exception 'Premature fulfillment';end if;
 end loop;
 perform public.telegram_service('finish',jsonb_build_object('lease',t));
 if (select fulfillment_status from public.orders where id=oid)<>'fulfilled' or not public.channel_access(u,chan) then raise exception 'Delivery incomplete';end if;
 update public.entitlements set starts_at=now()-interval '32 days',expires_at=now()-interval '2 days' where id=e;
 if public.telegram_service('inspect',d)->>'authorized' is distinct from 'false' then raise exception 'Expired membership';end if;
 perform public.telegram_service('unlink',a);
 if public.channel_access(u,chan) then raise exception 'Disconnect access';end if;
 begin perform public.telegram_service('begin',a);raise exception 'Premature relink';exception when insufficient_privilege then null;end;
 for i in 1..3 loop
 t:=gen_random_uuid();
 if not public.telegram_service('remove',jsonb_build_object('lease',t))?'chat' then raise exception 'removal missing';end if;
 perform public.telegram_service('removed',jsonb_build_object('lease',t));
 end loop;
 if exists(select from public.telegram_accounts where user_id=u) then raise exception 'Still linked';end if;
 d:=jsonb_build_object('update',82,'lease',gen_random_uuid());
 perform public.telegram_service('update',d);
 perform public.telegram_service('ack',d);
 if public.telegram_service('update',d)->>'done' is distinct from 'true' then raise exception 'update replay';end if;
end $$;
set local role authenticated;
do $$ begin
 begin perform public.telegram_service('work','{}');raise exception 'Customer accessed worker';exception when insufficient_privilege then null;end;
end $$;
rollback;
