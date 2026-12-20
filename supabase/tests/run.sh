#!/usr/bin/env bash
# Run as a non-root user with PostgreSQL 15+ (including pg_trgm) on PATH.
# All writes are confined to a throwaway Unix-socket-only cluster.
set -euo pipefail
cd "$(dirname "$0")/../.."
if ! command -v initdb >/dev/null && command -v pg_config >/dev/null; then
  PATH="$(pg_config --bindir):$PATH"
fi
if ! command -v initdb >/dev/null; then
  echo "PostgreSQL server tools are missing. Add the PostgreSQL bin directory to PATH." >&2
  exit 1
fi
unset PGSERVICE PGHOSTADDR PGOPTIONS PGUSER
PGHOST=$(mktemp -d)
export PGHOST
export PGDATABASE=postgres PGPORT=57444
trap 'pg_ctl -D "$PGHOST/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf -- "$PGHOST"' EXIT
initdb -A trust -E UTF8 -D "$PGHOST/db" >/dev/null
pg_ctl -D "$PGHOST/db" -o "-h '' -k $PGHOST -p $PGPORT" -l "$PGHOST/log" start >/dev/null
sql(){ psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
sql <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,email text,created_at timestamptz default now(),banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$
 select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$;
grant usage on schema auth to anon,authenticated,service_role;
alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
insert into auth.users(email_confirmed_at) values(now()),(now());
SQL
sql -f supabase/migrations/202612180001_customer_accounts.sql
sql <<'SQL'
insert into public.customer_profiles(user_id,display_name,story_updates)
 select id,'Listener',true from auth.users limit 1;
insert into public.saved_stories(user_id,story_id) select user_id,'emperor' from public.customer_profiles;
SQL
for migration in supabase/migrations/202612{19,20,21,22,23,24,25,26,27}*.sql; do sql -f "$migration"; done
sql <<'SQL'
do $$ begin
 if not exists(select from public.profiles join public.notification_preferences using(user_id) where story_updates)
 or not exists(select from public.wishlists where story_id='emperor')
 or exists(select from public.orders) or exists(select from public.stories)
 then raise exception 'Upgrade or empty production state failed'; end if;
end $$;
SQL
sql -f supabase/seeds/development.sql
sql -f supabase/tests/launch.sql
sql -f supabase/tests/customer_policies.sql
sql -f supabase/tests/commerce.sql
sql -f supabase/tests/telegram_fixture.sql
sql -f supabase/tests/admin.sql
sql -f supabase/tests/media.sql
sql -f supabase/tests/checkout.sql
sql -f supabase/tests/payments.sql
sql -f supabase/tests/telegram.sql
sql -f supabase/tests/lifecycle.sql
sql -f supabase/tests/readiness.sql
sql -f supabase/tests/catalog_scale.sql
echo "Migration, policy, pricing, channel and entitlement tests passed."

# The following simulated rows must commit across separate sessions, hence the isolated cluster.
sql <<'SQL'
update public.access_plans set renewal_minor=9900 where id='emperor-month';
SQL
owner=$(sql -c "select user_id from profiles limit 1")
prepare(){ sql -c "set role service_role; select prepare_order('$owner',gen_random_uuid(),'emperor-month',null,null,$1)"; }
first=$(prepare null)
race(){
 local marker="$PGHOST/locked"
 rm -f "$marker"
 sql >"$PGHOST/first" <<SQL &
begin;
set local role service_role;
$1;
\\! touch "$marker"
select pg_sleep(0.4);
commit;
SQL
 local pid=$!
 for _ in {1..100}; do if [[ -f "$marker" ]]; then break; fi; sleep 0.02; done
 test -f "$marker"
 sql -c "set role service_role; $2" >"$PGHOST/second"
 wait "$pid"
 grep -qx t "$PGHOST/first"
 grep -qx "$3" "$PGHOST/second"
}
capture="select record_capture('$first','test','txn','event',13000,'INR')"
race "$capture" "$capture" f
base=$(sql -c "select id from entitlements")
r1=$(prepare "'$base'")
r2=$(prepare "'$base'")
race "select record_capture('$r1','test','r1','ev1',9900,'INR')" "select record_capture('$r2','test','r2','ev2',9900,'INR')" t
sql <<'SQL'
do $$ begin
 if (select count(*) from sw_private.payment_events)<>3 or
    (select count(*) from sw_private.payments)<>3 or
    (select count(*) from sw_private.fulfillment_jobs where kind='grant')<>3 or
    (select count(*) from entitlements)<>3 or
    (select max(expires_at)-min(starts_at) from entitlements)<>interval '90 days'
 then raise exception 'Concurrent renewal or replay failure'; end if;
end $$;
SQL
echo "Concurrent duplicate capture and simultaneous renewal tests passed."

# Two customers review the same last-use coupon before either creates an order.
sql -c "insert into sw_private.coupons(code,currency,fixed_minor,max_uses,active) values('LAST7','INR',100,1,true)"
other=$(sql -c "select id from auth.users where id<>'$owner' limit 1")
review_cart(){
 local who="$1"
 sql <<SQL
set role service_role;
with added as (select cart_service('$who',null,'add','{"entry":{"kind":"plan","id":"frost-month"}}','test')->'quote' q),
review as (select cart_service('$who',null,'coupon',jsonb_build_object('revision',q->>'revision','code','LAST7'),'test')->'quote' q from added)
select jsonb_build_object('revision',q->>'revision','review',q->>'review','accepted',true) from review;
SQL
}
left=$(review_cart "$owner")
right=$(review_cart "$other")
one="select cart_service('$owner',null,'place','$left','test') ? 'order'"
two="select cart_service('$other',null,'place','$right','test') ? 'order'"
race "$one" "$two" f
test "$(sql -c "select count(*) from orders where coupon_code='LAST7'")" = 1
echo "Concurrent last-use coupon test passed."
# Race order creation and verification for the same reserved cart.
oid=$(sql -c "select id from orders where coupon_code='LAST7'")
start="select gateway_service('start','test','$owner','{\"id\":\"$oid\"}')->'fresh'='true'::jsonb"
race "$start" "$start" f
sql -c "select gateway_service('bind','test',null,'{\"id\":\"$oid\",\"gateway\":\"order_Race\"}')" >/dev/null
total=$(sql -c "select total_minor from orders where id='$oid'")
observe="select gateway_service('observe','test',null,'{\"id\":\"$oid\",\"gateway\":\"order_Race\",\"state\":\"captured\",\"payment\":\"pay_Race\",\"amount\":$total,\"currency\":\"INR\",\"source\":\"webhook\",\"refunds\":[]}') ? 'id'"
race "$observe" "$observe" t
test "$(sql -c "select count(*) from sw_private.fulfillment_jobs j join entitlements e on e.id=j.entitlement_id join order_items i on i.id=e.item_id where i.order_id='$oid' and j.kind='grant'")" = 1
echo "Concurrent gateway start and verified capture tests passed."
