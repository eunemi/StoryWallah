# Shopping and checkout

Apply [all migrations](backend.md) in order through `202612260001_readiness.sql`. Set SITE_URL, AUTH_SECRET, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY as described in the [setup guide](../README.md#enable-supabase). Keep SUPABASE_SERVICE_ROLE_KEY on the server. The server verifies the session and calls the restricted cart_service function. Never expose sw_private through the Data API. Disable the demo catalog in production. The offline sample cart only previews selections.

At the trusted reverse proxy, discard incoming X-Real-IP and set it to the actual client address. Guest mutation limits use a keyed hash of this value. Missing addresses share one bucket. Signed-in limits use the customer ID. The database limits order submissions to six and other mutations to sixty per minute per actor. Also rate-limit reads at the edge.

## Customer flow

- Add plans from a story or a collection from /offers. At /cart, change plans, remove selections, apply a single coupon or clear the cart. Each cart uses one currency. Scheduled plans have an inclusive start and exclusive end. Prices use integer minor units.
- Guest selections use a seven-day HTTP-only cookie pointing to a database cart. Signing in merges compatible selections into the account cart. Existing account selections take priority. Check the resulting list before submitting.
- At /checkout, review the episode ranges, channel coverage, access windows, discounts, Telegram status and refund terms. The database locks and reprices selections. Changed terms require review. The cart revision identifies retries for the same customer. The order stores the terms and intended mappings at purchase. Future catalog additions are excluded from existing memberships.
- A positive total creates a pending order. The customer can cancel before starting gateway payment. Pending reservations expire after 30 minutes. Once payment starts, the gateway order remains available for retry and reconciliation. Cart requests clean up expired pending orders and release coupons. Late captures are blocked even before cleanup. Use a scheduled cleanup worker before enabling live payments.
- A validated zero total creates a free order, records any redemption and queues pending entitlements without a payment receipt. No funds are refundable on these orders. Have the business review the interim refund wording before accepting money.
- /orders/[id] reads the customer's stored order and access state. Payment and delivery have separate statuses. Private delivery needs verified Telegram ownership, suitable enabled channels and the [Telegram worker](telegram.md). Never expose private links or channel IDs to the storefront.
- Renew from /account/library. An eligible replacement plan must cover the purchased episodes. Renewal pricing falls back to the selling price. Activation preserves remaining time by extending from the latest applicable expiry. Expired access starts again on activation.

## Discounts and providers

Configure coupons in the staff dashboard. A fixed amount or basis-point percentage applies to eligible spend after bundle savings. Limits include currency, minimum eligible spend, story or plan, cap, dates, first purchase, global uses and uses per account. Pending orders count toward limits. Cancellation and failure release reservations. No stacking is enabled.

See [Razorpay website checkout](../README.md#razorpay-website-checkout) for credential isolation, signed webhooks, gateway reconciliation, receipt and refund procedures.

This checkout is for the independent website. Digital goods sold inside Telegram bots and Mini Apps require [Telegram Stars](https://core.telegram.org/bots/payments-stars). Keep that payment flow separate and review platform rules before launch.

## Verification

Run `npm run test:db` with PostgreSQL server tools available. It creates an isolated cluster, runs migration and authorization tests, and races two sessions for one coupon use. Run `npm run typecheck`, `npm run lint`, `npm run build` and `npm test -- --workers=2`. Playwright uses http://127.0.0.1:3210.

For the opt-in checkout test, use only a disposable seeded local database with a fresh verified account and mapped test channels. For an isolated local database without Telegram credentials, load supabase/tests/telegram_fixture.sql only in that disposable test database. Create test codes as database owner.

```sql
insert into sw_private.coupons(code,currency,percent_bps,active)
values ('TEST7','INR',1000,true), ('FREE7','INR',10000,true);
```

Set SUPABASE_URL to the local HTTP origin with port and SW_CART_STATE to an absolute path to a private Playwright storage-state JSON file containing that account's session cookies for the test site. Keep it outside the repository. Leave gateway keys unset for this pending-order test. The test merges a guest cart and writes cancelled and free orders. Reset the fixture between runs.

See the [lifecycle guide](lifecycle.md) for renewal timing, upgrade eligibility, disputes, automatic payment checks and removal verification.
