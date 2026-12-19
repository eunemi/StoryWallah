begin;

create table public.customer_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 60),
  avatar text not null default 'initials' check (avatar in ('initials','garud','tigress','orbit','frost')),
  language text not null default 'English' check (language in ('English','Hindi')),
  story_updates boolean not null default false,
  access_reminders boolean not null default false
);
create table public.saved_stories (
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id text not null check (story_id ~ '^[a-z0-9-]{1,80}$'),
  saved_at timestamptz not null default now(),
  primary key(user_id,story_id)
);
create index saved_recent on public.saved_stories(user_id,saved_at desc);

-- Absence of a staff assignment means customer. Only trusted provisioning writes roles.
create table public.account_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check(role in ('customer','administrator','support'))
);
create table public.customer_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id text not null, story_title text not null, plan_name text not null,
  paid_paise bigint not null default 0 check(paid_paise>=0),
  created_at timestamptz not null default now(),
  payment_status text not null check(payment_status in ('pending','successful','failed','refunded')),
  fulfillment_status text not null check(fulfillment_status in ('pending','fulfilled','failed','cancelled')),
  unique (id,user_id,story_id)
);
create index orders_recent on public.customer_orders(user_id,created_at desc);
create table public.story_access (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid not null, story_id text not null,
  story_title text not null, plan_name text not null,
  first_episode integer not null check(first_episode>0),
  last_episode integer not null check(last_episode>=first_episode),
  purchased_at timestamptz not null, expires_at timestamptz,
  status text not null check(status in ('active','awaiting_activation','expired','revoked','pending_fulfillment')),
  check(status <> 'active' or expires_at is not null),
  foreign key(order_id,user_id,story_id) references public.customer_orders(id,user_id,story_id)
);
create index access_by_customer on public.story_access(user_id,purchased_at desc);
create table public.telegram_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  telegram_user_id bigint not null unique check(telegram_user_id>0),
  display_name text, verified_at timestamptz not null default now()
);

-- No client role can mint, redeem or inspect pairing challenges.
create schema if not exists sw_private;
revoke all on schema sw_private from public, anon, authenticated;
create table sw_private.telegram_challenges (
  token_digest bytea primary key check(octet_length(token_digest)=32),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  check(expires_at>created_at and expires_at<=created_at+interval '10 minutes')
);
create unique index one_unspent_challenge on sw_private.telegram_challenges(user_id) where consumed_at is null;
alter table sw_private.telegram_challenges enable row level security;
revoke all on sw_private.telegram_challenges from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['customer_profiles','saved_stories','account_roles','customer_orders','story_access','telegram_connections']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('create policy read_self on public.%I for select to authenticated using (user_id = (select auth.uid()))',t);
    if t <> 'telegram_connections' then
      execute format('grant select on public.%I to authenticated',t);
    end if;
  end loop;
end $$;
grant select(user_id,display_name,verified_at) on public.telegram_connections to authenticated;
grant insert,update on public.customer_profiles to authenticated;
create policy insert_self on public.customer_profiles for insert to authenticated with check(user_id=(select auth.uid()));
create policy edit_self on public.customer_profiles for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant insert(user_id,story_id),delete on public.saved_stories to authenticated;
create policy save_self on public.saved_stories for insert to authenticated with check(user_id=(select auth.uid()));
create policy remove_self on public.saved_stories for delete to authenticated using(user_id=(select auth.uid()));
notify pgrst,'reload schema';
commit;
