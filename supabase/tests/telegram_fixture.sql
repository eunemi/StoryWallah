-- Only in the isolated PostgreSQL test cluster. These are synthetic records.
insert into sw_private.telegram_channels(chat_id,story_id,first_episode,last_episode,enabled,permissions_verified_at)
 select -90000-row_number() over(order by id),id,1,episodes,true,now() from public.stories;
insert into sw_private.plan_channel_mappings
 select p.id,c.id from public.access_plans p join sw_private.telegram_channels c using(story_id)
 where p.first_episode=c.first_episode and p.last_episode=c.last_episode;
