begin;
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
set local search_path = public, extensions, pg_catalog;

-- Preserve Phase 03 identities, preferences and bookmarks in place.
alter table customer_profiles rename to profiles;
alter table account_roles rename to user_roles;
alter table telegram_connections rename to telegram_accounts;
alter table sw_private.telegram_challenges rename to telegram_link_tokens;
alter table saved_stories rename to wishlists;
alter table profiles add column created_at timestamptz not null default now(),
 add column updated_at timestamptz not null default now();
alter table user_roles add column created_at timestamptz not null default now();
create table roles (
  name text primary key check (name in ('customer','administrator','support'))
);
insert into roles values ('customer'),('administrator'),('support');
alter table user_roles add foreign key(role) references roles(name);
create index role_members on user_roles(role,user_id);
create table notification_preferences (
  user_id uuid primary key references profiles on delete cascade,
  story_updates boolean not null default false, access_reminders boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into notification_preferences(user_id,story_updates,access_reminders)
 select user_id,story_updates,access_reminders from profiles;
alter table profiles drop column story_updates, drop column access_reminders;

-- Historical rows have no verifiable plan snapshot. Keep them read-only in customer history.
alter table customer_orders set schema sw_private;
alter table story_access set schema sw_private;
revoke all on sw_private.customer_orders,sw_private.story_access from public,anon,authenticated;
grant usage on schema sw_private to authenticated;
grant select on sw_private.customer_orders,sw_private.story_access to authenticated;

create domain minor_amount as bigint check(value between 0 and 9007199254740991);
create domain currency_code as text check(value in ('INR','USD','EUR','GBP','AED'));
create domain catalog_id as text check(value ~ '^[a-z0-9][a-z0-9-]{0,79}$');
create table stories (
  id catalog_id primary key default gen_random_uuid()::text,
  slug catalog_id not null unique, title text not null check(length(trim(title)) between 1 and 180),
  description text not null check(length(description) between 1 and 10000),
  language text not null check(length(trim(language)) between 1 and 48),
  author text, narrator text, episodes int not null check(episodes>0),
  status text not null check(status in ('Ongoing','Completed')),
  visibility text not null default 'draft' check(visibility in ('draft','published','archived')),
  featured_rank int check(featured_rank>=0), trending_rank int check(trending_rank>=0),
  popularity int not null default 100000 check(popularity>=0),
  currency currency_code not null default 'INR',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(id,currency)
);
create index published_recent on stories(created_at desc,id) where visibility='published';
create index published_popular on stories(popularity,id) where visibility='published';
create index published_trending on stories(trending_rank) where visibility='published' and trending_rank is not null;
create index published_featured on stories(featured_rank) where visibility='published' and featured_rank is not null;
create index published_filters on stories(language,status) where visibility='published';
create index story_languages on stories using gin (lower(language) gin_trgm_ops);
create index story_titles on stories using gin (lower(title) gin_trgm_ops);
create table categories (
  id catalog_id primary key default gen_random_uuid()::text,
  name text unique not null check(length(trim(name)) between 1 and 48),
  position int not null default 0, active boolean not null default true
);
create table story_categories (
  story_id catalog_id references stories on delete cascade,
  category_id catalog_id references categories on delete cascade,
  position int not null default 0, primary key(story_id,category_id)
);
create index category_stories on story_categories(category_id,story_id);
-- Only application assets or paths under the project's public catalog storage bucket.
create table story_media (
  story_id catalog_id references stories on delete cascade,
  kind text check(kind in ('cover','banner')), alt text not null default '',
  path text not null check(path ~ '^/(art|storage/v1/object/public/catalog)/[A-Za-z0-9/_-]+\.(webp|png|jpg|jpeg|avif)$'),
  primary key(story_id,kind)
);
create table story_previews (
  id uuid primary key default gen_random_uuid(), story_id catalog_id not null references stories on delete cascade,
  title text not null, language text not null, transcript text, narrator text,
  path text not null check(path ~ '^/(previews|storage/v1/object/public/catalog)/[A-Za-z0-9/_-]+\.(mp3|ogg|m4a)$'),
  position int not null default 0, unique(story_id,path)
);
create table access_plans (
  id catalog_id primary key default gen_random_uuid()::text, story_id catalog_id not null,
  name text not null check(length(trim(name)) between 1 and 120), description text not null default '', badge text,
  duration_unit text not null check(duration_unit in ('hour','day','month','lifetime')),
  duration_count int, first_episode int not null check(first_episode>0),
  last_episode int not null check(last_episode>=first_episode),
  currency currency_code not null default 'INR',
  original_minor minor_amount, selling_minor minor_amount not null check(selling_minor>0),
  renewal_minor minor_amount check(renewal_minor>0),
  active boolean not null default false, starts_at timestamptz, ends_at timestamptz,
  activation text not null default 'immediate' check(activation in ('immediate','first_join')),
  window_hours int check(window_hours is null or (window_hours between 1 and 87600 and activation='first_join')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check(original_minor>=selling_minor), check(ends_at>starts_at),
  check(case when duration_unit='lifetime' then duration_count is null
        else duration_count is not null and duration_count between 1 and 100000 end),
  foreign key(story_id,currency) references stories(id,currency), unique(id,story_id,currency)
);
create index story_prices on access_plans(story_id,selling_minor) where active;
create index start_schedule on access_plans(starts_at) where active;
create index end_schedule on access_plans(ends_at) where active;

-- Not valid allows existing bookmarks for fixtures not yet imported. New rows must resolve.
alter table wishlists add foreign key(story_id) references stories(id) on delete cascade not valid;
create index wishlist_story on wishlists(story_id);

create table sw_private.telegram_channels (
  id uuid primary key default gen_random_uuid(), story_id catalog_id not null references stories,
  chat_id bigint not null unique check(chat_id<0), first_episode int not null check(first_episode>0),
  last_episode int not null check(last_episode>=first_episode),
  permissions_verified_at timestamptz, enabled boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check(not enabled or permissions_verified_at is not null)
);
create index channels_by_story on sw_private.telegram_channels(story_id);
create table sw_private.plan_channel_mappings (
  plan_id catalog_id references access_plans on delete cascade,
  channel_id uuid references sw_private.telegram_channels, primary key(plan_id,channel_id)
);
create index mapped_channel on sw_private.plan_channel_mappings(channel_id);
create table bundles (
  id catalog_id primary key default gen_random_uuid()::text, title text not null,
  currency currency_code not null default 'INR', selling_minor minor_amount not null check(selling_minor>0),
  active boolean not null default false, starts_at timestamptz, ends_at timestamptz, check(ends_at>starts_at),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(id,currency)
);
create table bundle_items (
  bundle_id catalog_id, story_id catalog_id, plan_id catalog_id not null, currency currency_code not null default 'INR',
  position int not null default 0, primary key(bundle_id,story_id),
  foreign key(bundle_id,currency) references bundles(id,currency) on delete cascade,
  foreign key(plan_id,story_id,currency) references access_plans(id,story_id,currency)
);
create index bundle_plans on bundle_items(plan_id);
create table sw_private.coupons (
  id uuid primary key default gen_random_uuid(), code text not null unique check(code ~ '^[A-Z0-9_-]{3,40}$'),
  currency currency_code not null, fixed_minor minor_amount check(fixed_minor>0),
  percent_bps int check(percent_bps between 1 and 9999), check(num_nonnulls(fixed_minor,percent_bps)=1),
  starts_at timestamptz, ends_at timestamptz, check(ends_at>starts_at),
  max_uses int check(max_uses>0), active boolean not null default false,
  created_at timestamptz not null default now()
);

create table orders (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users,
  request_id uuid not null, bundle_id catalog_id references bundles,
  currency currency_code not null, subtotal_minor minor_amount not null,
  discount_minor minor_amount not null default 0, total_minor minor_amount not null check(total_minor>0),
  paid_minor minor_amount not null default 0, check(total_minor=subtotal_minor-discount_minor),
  check(paid_minor in (0,total_minor)),
  status text not null default 'pending' check(status in
    ('pending','payment_processing','paid','failed','cancelled','refunded','partially_refunded')),
  fulfillment_status text not null default 'pending' check(fulfillment_status in ('pending','processing','fulfilled','failed','cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(user_id,request_id), unique(id,user_id), unique(id,currency),
  check((status in ('paid','partially_refunded','refunded'))=(paid_minor=total_minor))
);
create index orders_by_user on orders(user_id,created_at desc,id);
create index reconcile_pending on orders(status,updated_at) where status in ('pending','payment_processing');
create table order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null, user_id uuid not null,
  plan_id catalog_id not null, story_id catalog_id not null, currency currency_code not null,
  plan_name text not null, story_title text not null, first_episode int not null check(first_episode>0),
  last_episode int not null check(last_episode>=first_episode),
  duration_unit text not null check(duration_unit in ('hour','day','month','lifetime')), duration_count int,
  activation text not null check(activation in ('first_join','immediate')), window_hours int,
  price_minor minor_amount not null, terms jsonb not null check(jsonb_typeof(terms)='object'),
  created_at timestamptz not null default now(),
  check(case when duration_unit='lifetime' then duration_count is null else duration_count is not null and duration_count>0 end),
  foreign key(order_id,user_id) references orders(id,user_id),
  foreign key(order_id,currency) references orders(id,currency),
  foreign key(plan_id,story_id,currency) references access_plans(id,story_id,currency),
  unique(order_id,story_id), unique(id,user_id)
);
create index plan_purchases on order_items(plan_id);
create index customer_items on order_items(user_id,created_at desc);
create table sw_private.item_channels (
  item_id uuid references order_items, channel_id uuid references sw_private.telegram_channels,
  primary key(item_id,channel_id)
);
create index frozen_channel on sw_private.item_channels(channel_id);
create table sw_private.coupon_redemptions (
  coupon_id uuid references sw_private.coupons, user_id uuid, order_id uuid unique not null,
  created_at timestamptz not null default now(), primary key(coupon_id,user_id),
  foreign key(order_id,user_id) references orders(id,user_id)
);
create table sw_private.payments (
  id uuid primary key default gen_random_uuid(), order_id uuid not null,
  gateway text not null check(gateway ~ '^[a-z0-9_-]{1,32}$'),
  transaction_id text not null check(length(transaction_id) between 1 and 160),
  gateway_order_id text, amount_minor minor_amount not null check(amount_minor>0), currency currency_code not null,
  state text not null check(state in ('authorized','captured','failed','refunded','partially_refunded')),
  created_at timestamptz not null default now(), reconciled_at timestamptz,
  unique(gateway,transaction_id), foreign key(order_id,currency) references orders(id,currency)
);
create unique index one_capture on sw_private.payments(order_id) where state in ('captured','partially_refunded','refunded');
create index reconcile_payments on sw_private.payments(created_at) where reconciled_at is null;
create table sw_private.payment_events (
  gateway text, event_id text check(length(event_id) between 1 and 180),
  payment_id uuid not null references sw_private.payments, event_type text not null,
  received_at timestamptz not null default now(), primary key(gateway,event_id)
);
create index payment_history on sw_private.payment_events(payment_id);
create table sw_private.refunds (
  id uuid primary key default gen_random_uuid(), payment_id uuid not null references sw_private.payments,
  gateway_refund_id text unique not null, amount_minor minor_amount not null check(amount_minor>0),
  state text not null check(state in ('pending','processed','failed')), created_at timestamptz not null default now()
);
create index payment_refunds on sw_private.refunds(payment_id);
create table entitlements (
  id uuid primary key default gen_random_uuid(), user_id uuid not null, item_id uuid not null unique,
  renews_id uuid, status text not null check(status in ('pending','active','expired','revoked','suspended')),
  starts_at timestamptz, expires_at timestamptz, activation_deadline timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check(expires_at>starts_at), check(status<>'active' or starts_at is not null),
  check(status<>'pending' or starts_at is null),
  foreign key(item_id,user_id) references order_items(id,user_id), unique(id,user_id),
  foreign key(renews_id,user_id) references entitlements(id,user_id)
);
alter table order_items add column renewal_of uuid,
 add foreign key(renewal_of,user_id) references entitlements(id,user_id);
create index renewals on entitlements(renews_id) where renews_id is not null;
create index customer_access on entitlements(user_id,status,expires_at);
create index membership_expiry on entitlements(expires_at) where status='active';
create index activation_cutoff on entitlements(activation_deadline) where status='pending';
create table sw_private.telegram_invites (
  id uuid primary key default gen_random_uuid(), item_id uuid not null, channel_id uuid not null,
  invite_digest bytea unique not null check(octet_length(invite_digest)=32),
  expires_at timestamptz not null, consumed_at timestamptz, created_at timestamptz not null default now(),
  check(expires_at>created_at), foreign key(item_id,channel_id) references sw_private.item_channels
);
create table sw_private.channel_memberships (
  channel_id uuid references sw_private.telegram_channels, user_id uuid references auth.users,
  status text not null check(status in ('joined','left','removed','pending')),
  last_verified_at timestamptz, updated_at timestamptz not null default now(), primary key(channel_id,user_id)
);
create table sw_private.access_events (
  id uuid primary key default gen_random_uuid(), entitlement_id uuid not null references entitlements,
  event_key text not null unique, kind text not null, created_at timestamptz not null default now()
);
create index entitlement_history on sw_private.access_events(entitlement_id,created_at);
create table sw_private.fulfillment_jobs (
  id uuid primary key default gen_random_uuid(), entitlement_id uuid not null references entitlements,
  kind text not null check(kind in ('grant','recheck')), unique(entitlement_id,kind),
  state text not null default 'queued' check(state in ('queued','running','done','failed')),
  attempts int not null default 0 check(attempts>=0), run_at timestamptz not null default now(),
  locked_until timestamptz, updated_at timestamptz not null default now()
);
create index due_fulfillment on sw_private.fulfillment_jobs(run_at) where state in ('queued','failed');
create table sw_private.notification_jobs (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users,
  dedupe_key text unique not null, kind text not null, state text not null default 'queued'
    check(state in ('queued','running','done','failed')), attempts int not null default 0 check(attempts>=0),
  run_at timestamptz not null default now(), locked_until timestamptz, updated_at timestamptz not null default now()
);
create index due_notifications on sw_private.notification_jobs(run_at) where state in ('queued','failed');
create table site_settings (
  key text primary key check(key ~ '^[a-z_]{1,48}$'), value jsonb not null,
  is_public boolean not null default false, updated_at timestamptz not null default now()
);
create table homepage_sections (
  id text primary key check(id in ('trending','popular','recent')), title text not null,
  position int not null, size int not null check(size between 1 and 12), active boolean not null default true
);
insert into public.homepage_sections(id,title,position,size) values ('trending','Trending Stories',0,7);
insert into public.homepage_sections(id,title,position,size) values ('popular','Popular Stories',1,7);
insert into public.homepage_sections(id,title,position,size) values ('recent','Recently Added',2,6);
create table announcements (
  id uuid primary key default gen_random_uuid(), title text not null, body text not null,
  active boolean not null default false, starts_at timestamptz, ends_at timestamptz, check(ends_at>starts_at),
  created_at timestamptz not null default now()
);
create table support_tickets (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users,
  subject text not null check(length(trim(subject)) between 1 and 160),
  body text not null check(length(trim(body)) between 1 and 5000),
  status text not null default 'open' check(status in ('open','in_progress','closed')),
  response text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index customer_tickets on support_tickets(user_id,created_at desc);
create index support_queue on support_tickets(status,updated_at);
create table sw_private.audit_logs (
  id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users on delete set null,
  action text not null, resource text not null, resource_id text, created_at timestamptz not null default now()
);
create index audit_recent on sw_private.audit_logs(created_at desc);
create table sw_private.catalog_revision (
  singleton boolean primary key default true check(singleton), revision bigint not null default 1
);
insert into sw_private.catalog_revision default values;

-- Narrow grants explicitly, including on installations with Supabase's default grants.
create function sw_private.staff(allowed text[]) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.user_roles where user_id=auth.uid() and role=any(allowed))
$$;
create function sw_private.touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=clock_timestamp(); return new; end $$;
create function sw_private.changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- An RLS-filtered UPDATE affecting zero rows can still fire statement triggers.
 if auth.uid() is not null and not sw_private.staff(array['administrator']) then return null; end if;
 update sw_private.catalog_revision set revision=revision+1;
 insert into sw_private.audit_logs(actor_id,action,resource) values(auth.uid(),tg_op,tg_table_name);
 return null;
end $$;
do $$
declare t text;
begin
 foreach t in array array['profiles','roles','user_roles','telegram_accounts','notification_preferences','wishlists',
  'stories','story_categories','categories','story_media','story_previews','access_plans','orders','order_items',
  'bundles','bundle_items','entitlements','site_settings','homepage_sections','announcements','support_tickets']
 loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  if t not in ('roles','telegram_accounts') then execute format('grant select on public.%I to authenticated',t); end if;
 end loop;
 foreach t in array array['telegram_link_tokens','telegram_channels','plan_channel_mappings','coupons',
  'coupon_redemptions','payments','payment_events','refunds','item_channels','telegram_invites','channel_memberships',
  'access_events','fulfillment_jobs','notification_jobs','audit_logs','catalog_revision']
 loop
  execute format('alter table sw_private.%I enable row level security',t);
  execute format('revoke all on sw_private.%I from public,anon,authenticated,service_role',t);
 end loop;
 foreach t in array array['stories','story_categories','categories','story_media','story_previews','access_plans',
  'bundles','bundle_items','site_settings','homepage_sections','announcements']
 loop
  execute format('grant select on public.%I to anon',t);
  execute format('grant insert,update,delete on public.%I to authenticated',t);
  execute format('create policy edit_business on public.%I for all to authenticated using
    ((select sw_private.staff(array[''administrator'']))) with check ((select sw_private.staff(array[''administrator''])))',t);
  execute format('create trigger catalog_change after insert or update or delete on public.%I
   for each statement execute function sw_private.changed()',t);
 end loop;
 foreach t in array array['notification_preferences','orders','order_items','entitlements','support_tickets']
 loop
  execute format('create policy read_self on public.%I for select to authenticated using(user_id=(select auth.uid()))',t);
 end loop;
 foreach t in array array['public.profiles','public.notification_preferences','public.access_plans','public.stories',
  'public.orders','public.bundles','public.entitlements','public.site_settings','public.support_tickets',
  'sw_private.telegram_channels','sw_private.channel_memberships','sw_private.fulfillment_jobs','sw_private.notification_jobs']
 loop
   execute format('create trigger touch before update on %s for each row execute function sw_private.touch()',t);
 end loop;
end $$;
revoke execute on all functions in schema sw_private from public,anon,authenticated,service_role;
grant execute on function sw_private.staff(text[]) to authenticated;
grant select(user_id,display_name,verified_at) on telegram_accounts to authenticated;
grant insert(user_id,display_name,avatar,language), update(display_name,avatar,language,user_id) on profiles to authenticated;
grant insert(user_id,story_updates,access_reminders),update(story_updates,access_reminders,user_id)
 on notification_preferences to authenticated;
create policy preferences_self on notification_preferences for all to authenticated
 using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant insert(user_id,story_id),delete on wishlists to authenticated;
drop policy save_self on wishlists;
create policy save_self on wishlists for insert to authenticated with check(
 user_id=(select auth.uid()) and exists(select from stories where id=story_id and visibility='published'));
grant insert(user_id,subject,body),update(status,response) on support_tickets to authenticated;
create policy ticket_self on support_tickets for insert to authenticated with check(user_id=(select auth.uid()));
create policy staff_tickets on support_tickets for select to authenticated using((select sw_private.staff(array['administrator','support'])));
create policy handle_tickets on support_tickets for update to authenticated using((select sw_private.staff(array['administrator','support'])));
create policy public_stories on stories for select to anon,authenticated using(visibility='published');
create policy public_categories on categories for select to anon,authenticated using(active);
create policy public_genres on story_categories for select to anon,authenticated using(
 exists(select from stories s where s.id=story_id) and exists(select from categories c where c.id=category_id));
create policy public_media on story_media for select to anon,authenticated using(exists(select from stories s where s.id=story_id));
create policy public_previews on story_previews for select to anon,authenticated using(exists(select from stories s where s.id=story_id));
create policy public_plans on access_plans for select to anon,authenticated using(
 active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now())
 and exists(select from stories s where s.id=story_id));
-- Only complete offers may be discovered, including through the raw Data API.
create function sw_private.bundle_visible(bid text) returns boolean language sql stable security definer set search_path='' as $$
 select count(*) between 2 and 30 and coalesce(bool_and(s.visibility='published' and p.active
  and (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>now())),false)
 from public.bundle_items i join public.access_plans p on p.id=i.plan_id
 join public.stories s on s.id=i.story_id where i.bundle_id=bid
$$;
revoke execute on function sw_private.bundle_visible(text) from public;
grant execute on function sw_private.bundle_visible(text) to anon,authenticated;
create policy public_bundles on bundles for select to anon,authenticated using(
 active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now())
 and sw_private.bundle_visible(id));
create policy public_bundle_items on bundle_items for select to anon,authenticated using(
 exists(select from bundles b where b.id=bundle_id) and exists(select from access_plans p where p.id=plan_id));
create policy public_sections on homepage_sections for select to anon,authenticated using(active);
create policy public_settings on site_settings for select to anon,authenticated using(is_public);
create policy public_announcements on announcements for select to anon,authenticated using(
 active and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()));

-- A channel must be wholly covered by the plan. Lock the parent rows on child writes.
create function sw_private.guard_range() returns trigger language plpgsql security definer set search_path='' as $$
declare p public.access_plans; ch sw_private.telegram_channels; n int;
begin
 if tg_table_name='plan_channel_mappings' then
  select * into strict p from public.access_plans where id=new.plan_id for update;
  select * into strict ch from sw_private.telegram_channels where id=new.channel_id for share;
  if p.story_id<>ch.story_id or ch.first_episode<p.first_episode or ch.last_episode>p.last_episode then
    raise exception 'Channel content exceeds plan' using errcode='23514';
  end if;
 elsif tg_table_name='stories' then
  if exists(select from public.access_plans where story_id=new.id and last_episode>new.episodes)
    or exists(select from sw_private.telegram_channels where story_id=new.id and last_episode>new.episodes)
    then raise exception 'Story still has longer plans or channels' using errcode='23514'; end if;
 else
  select episodes into strict n from public.stories where id=new.story_id for share;
  if new.last_episode>n then raise exception 'Episode exceeds story' using errcode='23514'; end if;
  if tg_table_name='telegram_channels' and tg_op='UPDATE' then
   if (new.story_id,new.first_episode,new.last_episode,new.chat_id) is distinct from
      (old.story_id,old.first_episode,old.last_episode,old.chat_id) then
    raise exception 'Channel identity and contents are fixed. Create a new channel.' using errcode='23514'; end if;
  elsif tg_table_name='access_plans' and tg_op='UPDATE' then
   if exists(select from sw_private.plan_channel_mappings m join sw_private.telegram_channels c on c.id=m.channel_id
    where m.plan_id=new.id and (c.story_id<>new.story_id or c.first_episode<new.first_episode or c.last_episode>new.last_episode))
    then raise exception 'Current channel exceeds revised plan' using errcode='23514'; end if;
  end if;
 end if;
 return new;
end $$;
revoke execute on function sw_private.guard_range() from public,anon,authenticated,service_role;
create trigger check_channels before insert or update on sw_private.plan_channel_mappings for each row execute function sw_private.guard_range();
create trigger check_plans before insert or update on access_plans for each row execute function sw_private.guard_range();
create trigger check_contents before insert or update on sw_private.telegram_channels for each row execute function sw_private.guard_range();
create trigger check_length before update of episodes on stories for each row execute function sw_private.guard_range();
create function sw_private.immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Purchase snapshot is immutable' using errcode='23514'; end $$;
revoke execute on function sw_private.immutable() from public,anon,authenticated,service_role;
create function sw_private.order_transition() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status<>old.status and not (
  (old.status='pending' and new.status in ('payment_processing','paid','failed','cancelled')) or
  (old.status='payment_processing' and new.status in ('paid','failed','cancelled')) or
  (old.status='paid' and new.status in ('partially_refunded','refunded')) or
  (old.status='partially_refunded' and new.status='refunded')
 ) then raise exception 'Invalid order transition' using errcode='23514'; end if;
 return new;
end $$;
revoke execute on function sw_private.order_transition() from public,anon,authenticated,service_role;
create trigger enforce_order_transition before update of status on orders for each row execute function sw_private.order_transition();
create trigger frozen_items before update or delete on order_items for each row execute function sw_private.immutable();
create trigger frozen_channels before update or delete on sw_private.item_channels for each row execute function sw_private.immutable();
create trigger frozen_price before update of user_id,request_id,bundle_id,currency,subtotal_minor,discount_minor,total_minor
 on orders for each row execute function sw_private.immutable();
notify pgrst,'reload schema';
commit;
