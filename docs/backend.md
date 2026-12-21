# StoryWallah backend

StoryWallah targets Supabase PostgreSQL 15 or newer. The application has three trust boundaries.

| Caller | Database access | Implementation |
| --- | --- | --- |
| Visitor or public page, including a staff member browsing the store | Publishable key alone, with published data only | [Catalog](../src/backend/catalog.ts) and [Data API](../src/backend/database.ts) |
| Signed-in account or staff action | Verified user session, scoped queries, explicit grants and row policies | [Account reads](../src/backend/account/data.ts), [account actions](../src/backend/account/actions.ts), [administration](../src/backend/administration.ts) |
| Server-side checkout, storage service and payment processing and Telegram worker | Server secret and specifically granted database operations | [Commerce](../src/backend/commerce.ts) and [transaction functions](../supabase/migrations/202612190002_operations.sql) |

The [checkout server action](checkout.md) submits orders through the restricted cart service. The [Razorpay webhook](../src/app/api/webhooks/razorpay/route.ts) requires signed raw requests. The [Telegram webhook and delivery worker](telegram.md) use separate secrets. Importing a worker module does not start a payment or send a message. The public guest bookmark route only accepts a bounded list of catalog IDs.

## Installation and upgrades

1. Configure the project as described in the [README](../README.md#enable-supabase). Make a backup and rehearse on a staging copy before an upgrade. Coordinate the schema change and application release because several Phase 03 tables are renamed.
2. Use the migrations in filename order. Each file is transactional and is applied once. Existing Phase 03 deployments start at the first December 19 migration. Use the Supabase SQL editor as database owner or your migration runner. Keep the Data API enabled for `public` and leave `sw_private` out of the exposed schemas. The migrations expect Supabase's `auth.users`, `auth.uid()`, `anon`, `authenticated`, `service_role` and permission to install `pg_trgm`.
3. Production starts with roles and shelf definitions only. For disposable development databases, optionally apply [development.sql](../supabase/seeds/development.sql) once. The seed contains only sample public content and prices. It does not provision customers, channels, memberships or payments.
4. After importing the real catalog, check unmatched legacy bookmark IDs with the query below. Import corresponding stories or resolve the old IDs before validating the foreign key. Its initial `NOT VALID` preserves historical bookmarks while enforcing new writes. Unknown and unpublished stories are hidden in `saved_catalog`.
5. For rollback, restore the pre-upgrade backup together with the previous application release. Preserve and reconcile any later writes before switching traffic.

```sql
select w.story_id, count(*) from public.wishlists w
left join public.stories s on s.id=w.story_id
where s.id is null group by w.story_id;

-- Once there are no unmatched bookmarks
alter table public.wishlists validate constraint wishlists_story_id_fkey;
```

### Migration map

| File | Changes |
| --- | --- |
| [Phase 03](../supabase/migrations/202612180001_customer_accounts.sql) | Original account tables and customer policies |
| [Business schema](../supabase/migrations/202612190001_business_schema.sql) | Upgrade, keys, indexes, check constraints, grants, RLS, channel boundaries, frozen terms and order transitions |
| [Operations](../supabase/migrations/202612190002_operations.sql) | Profile update, channel mapping, order preparation, capture, activation and access checks |
| [Read models](../supabase/migrations/202612190003_read_models.sql) | Account history, saved catalog, search, facets, related stories, public offers and revision key |
| [Administration](../supabase/migrations/202612200001_admin.sql) | [Staff workflows](admin.md), reporting, scheduled publication, media, gifts, restricted coupons and audit records |
| [Media](../supabase/migrations/202612210001_media.sql) | [Private storage](storage.md), upload reservations, thumbnails, access checks, preview metadata and media replacement |
| [Checkout](../supabase/migrations/202612220001_checkout.sql) | Guest and account carts, repricing, reservations, orders, free fulfillment and renewals |
| [Payments](../supabase/migrations/202612230001_payments.sql) | Gateway order claims, event deduplication, refund reservations, reconciliation and receipts |
| [Telegram](../supabase/migrations/202612240001_telegram.sql) | Account confirmation, channel verification, invitation authorization, membership and leased delivery jobs |
| [Lifecycle](../supabase/migrations/202612250001_lifecycle.sql) | Expiration, notification dispatch, access audits, reconciliation and [operator controls](lifecycle.md) |
| [Readiness](../supabase/migrations/202612260001_readiness.sql) | Verified session checks, scoped search, ticket throttling, sitemap, health checks and stale reservation cleanup |
| [Launch](../supabase/migrations/202612270001_launch.sql) | Operator bootstrap, reviewed public policies and keyed API budgets |

### Ownership and relations

| Area | Relations and responsibilities |
| --- | --- |
| Identity | `auth.users` anchors `profiles`, `notification_preferences`, `user_roles`, `telegram_accounts` and `wishlists`. The `roles` dictionary allows one assigned role per account. An absent assignment resolves to customer. Existing identities and preferences are preserved. |
| Content | `stories` links to `categories` through `story_categories`. Each story supports an ordered set of genres, cover and banner in `story_media`, multiple `story_previews` and one or more `access_plans`. IDs stay stable across slug changes. |
| Merchandise | `bundles` contain one plan per included story in `bundle_items`. `sw_private.coupons` and `coupon_redemptions` hold time limits, usage limits and configurable per-customer limits. |
| Purchases | `orders` hold totals, owner, idempotency key and separate payment and fulfillment states. `order_items` freeze plan conditions. `entitlements` reference items, users and prior grants. `order_history` and `library_access` also read the owner’s Phase 03 `customer_orders` and `story_access` from the private schema. Historical rows never establish new channel rights. |
| Payments | Private `payments`, `payment_events` and `refunds` separate provider transactions, deduplication and refund history. The service-only `gateway_service` records verified observations. The owner-scoped `payment_summary` reads receipt data. Raw secrets and complete webhook bodies are not stored. |
| Telegram | Private `telegram_link_tokens`, `telegram_channels`, `plan_channel_mappings`, `item_channels`, `telegram_invites` and `channel_memberships` separate verification, current configuration, frozen purchases and observed membership. |
| Operations | Private `access_events`, `fulfillment_jobs` and `notification_jobs` track transitions, retries, leases and deduplication. `audit_logs` records catalog writes, mapping changes and server operations. `catalog_revision` invalidates public content. |
| Store and support | `homepage_sections`, `site_settings` and `announcements` have explicit visibility controls. `support_tickets` allows customers to open and read their own tickets. Support and administrators may respond and change ticket status. |

## Catalog and pricing

Publish by changing `visibility` from `draft` to `published`. Archive to remove a title from discovery. Lower rank values sort first. A null featured or trending rank excludes a title from that selection. Set a category's position in `story_categories` to choose the primary genre. New uploads use the [private media workflow](storage.md). Legacy media paths must point to local artwork or previews, or start with `/storage/v1/object/public/catalog/` for a project-hosted public asset. Configure the Supabase URL before building so Next.js allows the correct image origin. Only put public previews and approved artwork in that bucket. Private episodes stay on Telegram.

Search uses literal case-insensitive terms, trigram indexes, language and category matches, price bounds and stable ordering. The server selects IDs before loading plans and media. Catalog pages contain eight stories. Account pages contain twelve rows, and the overview requests counts. Only bookmark IDs for visible cards are passed to the browser. Public home, facets, detail and related queries use a cache key containing the project, content revision and latest plan or bundle schedule boundary. A request reads the revision without caching. Editorial changes or the next availability transition select a new key. Customer data and arbitrary searches bypass shared caches.

All supported currencies use two minor digits. The storefront's rupee bounds select INR plans. Price sorting groups currencies with INR first. The order transaction uses integer minor amounts and floors percentage discounts in basis points. The plan's original amount and selling amount determine displayed savings. Scheduled availability is inclusive at the start and exclusive at the end.

For example, this creates a 30-day INR 130 offer for a published story with 1,600 episodes. Use a new plan ID for materially different terms. Verify and attach private channels before activating this draft. Paid checkout requires verified coverage.

```sql
insert into public.access_plans
 (id,story_id,name,duration_count,duration_unit,first_episode,last_episode,
  selling_minor,currency,activation,active)
select 'emperor-30-days',id,'30-day pass',30,'day',1,1600,
       13000,'INR','immediate',false
from public.stories where slug='god-king-emperor' and episodes>=1600;
```

## Order and access invariants

1. The internal preparation service derives user identity from the verified session. Checkout uses the stored cart revision for idempotency and checks the reviewed quote. The database locks the selected resources, checks visibility, schedules, currency and ownership, then calculates totals. A matching replay returns the original order.
2. Each item preserves name, range, price before order discounts, duration, activation, window, promotional conditions and mapped channels. Order-level discounts and final amounts are frozen separately. A verified channel must belong to the same story and fit entirely inside the plan. The union of enabled channels must cover the exact episode range. A channel cannot conceal selected episodes from members. Provision different channels when content boundaries change. Actual channel contents and bot permissions still require operational verification before enabling a channel.
3. The [gateway service](../src/backend/payments/service.ts) checks provider records before calling the capture transaction. The transaction locks the order and checks currency, amount and payable state. Unique gateway transaction IDs, event IDs, item grants and job keys protect against replay. One transaction records the payment, marks the order paid, grants entitlements and queues fulfillment. A grant never marks Telegram delivery complete.
4. Access uses UTC timestamps and half-open intervals. Hours and days use UTC arithmetic, months use calendar addition, and lifetime has no end. Immediate access starts at capture. First-join access remains pending until a verified account and recent joined membership exist for a purchased channel. Activation after an optional deadline fails. A renewal serializes on customer and story and appends to the latest active or scheduled expiry. The cart blocks overlapping purchases.
5. The [scheduled worker](lifecycle.md) checks authorization against every purchased mapping immediately before removal. Active coverage and eligible first-join grants protect membership. Payment checks also run periodically.

## Permissions and checks

Public reads use the publishable key on the `apikey` header. Customer actions use the signed-in client. Staff changes require both the server role guard and database authorization. Only the owner can assign staff roles through the dashboard. Owners and administrators can manage stored access and private chat mappings. Gateway capture and verified membership events remain worker-only. Customer history views are security invokers. Definer operations use a fixed search path and explicit execute grants. Keep privileged credentials out of client code and logs. See [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) and [RLS and views](https://supabase.com/docs/guides/database/postgres/row-level-security).

Run `npm run test:db` as a non-root user with PostgreSQL 15+ binaries and the trigram extension installed. The runner creates and removes a disposable local cluster using a private Unix socket. It supplies a minimal Auth schema, simulates request claims and checks upgrades, permissions, pricing, immutable snapshots, bundle fulfillment, activation, overlap, event replay and concurrent renewals in separate sessions. The SQL test files can also run inside an isolated seeded Supabase database with two confirmed test users. Each rolls back. Browser and SMTP tests are described in the README.
