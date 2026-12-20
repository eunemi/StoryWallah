# StoryWallah administration

## First owner

Follow [Supabase setup](../README.md#enable-supabase), through the December 24 Telegram migration. Register, verify the email address and independently confirm the intended owner's Auth UUID. A trusted database operator can provision that account once. Replace the placeholder before running this in the correct project's SQL editor.

```sql
insert into public.user_roles (user_id, role)
select id, 'owner' from auth.users
where id = '<verified UUID>'::uuid and email_confirmed_at is not null
on conflict (user_id) do update set role = excluded.role
returning user_id, role;
```

Expect exactly one returned row. Sign in at `/admin`. Open Staff roles to assign existing accounts. The UI cannot grant or remove ownership. Keep owner recovery under database operator control. Staff requests use the signed-in session. Keep `sw_private` out of the Data API.

| Role | Scope |
| --- | --- |
| Owner | All sections and staff assignments |
| Administrator | All sections except staff, including customer suspension, access and private channel mappings |
| Content manager | Stories, categories, media and homepage sections |
| Finance manager | Pricing, coupons, bundles, orders, payments and analytics. Channel mappings are excluded. |
| Support | Customer, order and access lookup, ticket responses |
| Customer or visitor | No dashboard access |

The [server](../src/admin/server.ts) checks each requested section. The [database](../supabase/migrations/202612200001_admin.sql) verifies roles separately. Restricted staff land on their first allowed page. Review Activity after sensitive changes. Keep credentials and private customer information out of reasons. Suspension sets Auth's ban timestamp. Test existing session expiry and refresh behavior on staging before relying on immediate lockout.

## Operations

Story searches match title, ID, slug, author and narrator. Prefix a query with `all:` to search the expanded record including media details. Customers can submit ten support requests per hour. Use Tickets to reply and record a reason. The customer can read replies in Account → Customer support.

- Save stories as drafts, preview, then publish. A future UTC publish time delays storefront visibility. Archive hides the listing. Restore by saving a draft or publishing again. Disable categories to hide them and retain story links. Position controls ordering.
- Follow the [media guide](storage.md) for private uploads, reuse, replacement, storage limits and cleanup. Use the linked-record picker to attach existing media.
- Story CSV imports accept 1–100 rows up to 1 MB. Use exported column names. Matching IDs update records. Rows save independently, so check completed rows before retrying. Each filtered export returns at most 1,000 records. Narrow large exports with filters. Treat downloaded customer data as confidential.
- Enter money in minor units and percentages in basis points. A ₹130 selling price is 13000 and 15% is 1500. Plan changes apply to future orders. Membership offers are fixed collections of 2–30 story plans with individual durations. There is no automatic billing. Use the genre or all-access selector to assemble a fixed list of matching plans. Check inclusions before saving. Use scheduled plans for limited prices. A zero selling price makes the plan free. [Coupons](checkout.md) reserve usage when an order is created.
- Appearance and Settings share one draft. Publishing replaces the public design and clears the draft. Homepage section edits and story rankings take effect separately. Preview cards show selected content and local artwork.
- Use the [Telegram setup guide](telegram.md) to verify private channels and attach them to plans. Revocations, expiry and account suspension trigger membership checks. New gifts with complete verified channel mappings include delivery. See the [lifecycle guide](lifecycle.md) for access controls, automation alerts, reminders, announcement tests and retries. Open Payments → Details for the provider references, verification source, refund status and reconciliation actions. Owners, administrators and finance managers can request refunds using the [payment runbook](../README.md#razorpay-website-checkout). CSV exports include up to 1,000 matching records. Narrow date ranges for larger exports.

## Report definitions

Gross receipts sum positive paid amounts before refunds in the selected currency, grouped by UTC order creation date. Today and month-to-date use UTC calendar boundaries. Chart ranges include today and apply to receipt and account growth charts. Empty buckets are omitted. Lifetime totals exclude legacy history lacking normalized order records.

Sales count paid order items grouped by purchased story title, plan name and currency. Gross sales allocate order discounts proportionally by line price. Bestseller counts combine plans. Customers count Auth registrations including staff. Published stories exclude future publication dates. Active and expired counts use effective library rows including complimentary grants. Upcoming expirations exclude lifetime access. Pending includes processing orders. Failed jobs count current failed fulfillment records.

Payment success divides orders with recorded receipts by paid, partially refunded, refunded and failed orders. Renewal share divides linked renewal entitlements by all purchased entitlements. It measures the sales mix. Coupon uses count reservations. Ratios without a denominator are unavailable.

## Verification

Run `npm run test:db` for disposable PostgreSQL migration, authorization, audit and commerce checks. Run `npm run typecheck`, `npm run lint`, `npm run build` and `npm test`. The browser suite includes guest redirects across all admin sections.

On a seeded staging instance verify owner and customer sessions separately. Check all sections at 320, 375, 768, 1024, 1440 and 1920 CSS pixels. Create a draft with a unique slug, reload, change its title, publish and add an eight-hour plan. Check the public page as a guest, archive and confirm a 404. Finish before running fixed-size catalog tests.
