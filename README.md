# StoryWallah

**Phase 12** · [Protected catalog preview](https://storywallah-8st73fhtz-arya-s-projects-fb726185.vercel.app) · [Current verification and blockers](PRODUCTION_READINESS_REPORT.md). Commercial sales are disabled. Use the authorized Vercel team account to access staging.

Start with [deployment](DEPLOYMENT_GUIDE.md), [environment setup](ENVIRONMENT_SETUP.md) and [owner provisioning](ADMIN_USER_GUIDE.md). Complete [payments](PAYMENT_SETUP.md), [Telegram](TELEGRAM_SETUP.md), [security and recovery](SECURITY_REPORT.md) and the [launch checklist](LAUNCH_CHECKLIST.md) before activation. The existing staging project has already received the migrations and test catalog.

Phase 11 adds [production checks and the readiness report](PRODUCTION_READINESS_REPORT.md). Phase 10 adds [access expiration, renewal recovery and notifications](docs/lifecycle.md). Install the scheduler when upgrading. Phase 09 adds [Telegram linking and private channel delivery](docs/telegram.md). Phase 08 integrates [Razorpay website checkout](#razorpay-website-checkout), reconciliation, printable receipts and authorized refunds. Phase 07 added [database carts, offers, checkout and renewals](docs/checkout.md). Phase 06 added [private Supabase Storage, direct uploads and media publishing](docs/storage.md) to the [staff dashboard](docs/admin.md) at [/admin](http://localhost:3000/admin) and connected the Next.js storefront and customer accounts to Supabase PostgreSQL. The [backend guide](docs/backend.md) covers migrations, roles, catalog management, pricing, order transactions, channel restrictions and verification. Live payments default to disabled. Delivery requires a configured bot and scheduled worker.

## What’s available

- [Home](http://localhost:3000/) features four stories, genre shortcuts, collections, bookmarks and sample offers.
- [Explore Stories](http://localhost:3000/stories) supports title, genre and language search, price bounds, story status, sorting, result counts, empty states and a mobile filter drawer. Eight results are returned per page.
- [God King Emperor](http://localhost:3000/stories/god-king-emperor) in the development catalog demonstrates a 1,600-episode title, a ₹130 monthly offer, two English previews, time-based access plans and related stories. Each of the 13 published stories has its own URL, metadata, FAQs and plan selection. Unknown slugs return HTTP 404.
- The desktop summary and mobile purchase bar update as plans change. Add a plan or [offer](http://localhost:3000/offers) to the [cart](http://localhost:3000/cart), then sign in for [checkout](http://localhost:3000/checkout). Positive totals create pending orders. Validated zero totals use separate fulfillment.
- Preview controls include play, pause, seek, replay, volume, mute, speed, track selection and transcripts. Previews support a persistent mini-player and verified uploads from private storage. Legacy local files and public catalog URLs remain supported. Unconfigured tracks show an unavailable state and failed loads can be retried.
- [Sign in](http://localhost:3000/login), [registration](http://localhost:3000/register), email verification, password recovery and optional Google sign-in share the storefront design. Signing in from a plan returns you to that story with the available plan selected.
- [Account](http://localhost:3000/account) shows active and expired access counts, orders, Telegram status and saved stories. Open the account menu on phones or use the desktop sidebar.
- [My Library](http://localhost:3000/account/library) shows purchased access. [Purchase history](http://localhost:3000/account/orders) shows payment and delivery states. Both use server records and start empty. Eligible purchases support renewal from the library. Captured Razorpay orders include printable receipts. Connect Telegram and request personal invitations from Telegram settings.
- [Saved stories](http://localhost:3000/account/saved) sync across signed-in sessions. [Settings](http://localhost:3000/account/settings) includes a display name, a choice of avatars, read-only verified email, a password reset link, language and notification preferences. [Notifications](http://localhost:3000/account/notifications) shows delivered account messages. [Support](http://localhost:3000/account/support) offers self-service help.

See the [desktop catalog](docs/screenshots/phase02-catalog-desktop.jpg), [desktop story](docs/screenshots/phase02-emperor-desktop.jpg) and [mobile story](docs/screenshots/phase02-emperor-mobile.jpg).

## Catalog URLs and data

Example search [Hindi fantasy from ₹100 to ₹150](http://localhost:3000/stories?genre=Fantasy&language=Hindi&min=100&max=150&sort=low).

| Parameter | Meaning |
| --- | --- |
| `q` | Case-insensitive terms matched across title, genre and story language |
| `genre`, `language`, `status` | Exact catalog labels such as Fantasy, Hindi and Ongoing |
| `min`, `max` | Inclusive rupee bounds on the lowest available selling price |
| `sort` | `popular` (default), `recent`, `low` or `high` |
| `collection` | Optional homepage shelf, one of `trending`, `popular` or `recent` |
| `page` | One-based page number, clamped to available results |

Search and price edits are debounced by 180 ms. Edits reset pagination. PostgreSQL matches all search terms, filters and sorts published stories, and returns one page at a time. The server loads media and plans for those IDs. Related stories favor shared categories. A story slug can be published or archived without a new build.

With no Supabase variables, a local origin and demo mode allowed, the app uses the original 13-story catalog. Sign-in stays disabled. Once a database is configured, an empty catalog shows an empty state and database failures show a retry screen. The application never silently substitutes sample prices for a failed query.

## Local setup

Use Node.js 22 (see `.nvmrc`) and npm. The project includes an npm lockfile for reproducible installs.

```sh
npm ci
npm run dev
```

Set the server environment variable `SITE_URL` to the public origin before building for deployment. Canonical and Open Graph URLs default to `http://localhost:3000`.

Visit [localhost:3000](http://localhost:3000). To run an optimized build, stop the development server and run the following commands.

```sh
npm run build
npm start
```

## Enable Supabase

1. Copy [`.env.example`](.env.example) to `.env.local`. Keep the local copy out of Git. Set the same variables on the deployment server. Use bare origins without a trailing slash.
2. Set `SITE_URL` to the exact origin you open in the browser, such as `http://localhost:3000`. Use HTTPS for deployment. Set `SUPABASE_URL` to your Supabase project URL and `SUPABASE_PUBLISHABLE_KEY` to its `sb_publishable_…` key. Set `SUPABASE_SERVICE_ROLE_KEY` on the server for media signing, verification, delivery and trusted commerce operations. Follow the [storage setup guide](docs/storage.md). Set `ALLOW_DEMO_CATALOG=false` for deployment. Generate `AUTH_SECRET` with `openssl rand -hex 32` and keep it private and consistent across instances.
3. Apply all [migrations](supabase/migrations/) in filename order, skipping any already applied. Read the [upgrade notes](docs/backend.md#installation-and-upgrades) first. Keep `sw_private` outside the Data API. Development environments can load the [optional demo seed](supabase/seeds/development.sql) once after migration. Leave this seed out of production.
4. Enable email/password signups and email confirmation in Supabase Auth. Configure the provider's password policy to match the app where possible. StoryWallah requires 10–128 characters with a letter and a digit. Set Auth's Site URL to `SITE_URL`. Allow the callback on that exact origin with its query string, for example `http://localhost:3000/auth/callback**` in development. Include only trusted origins. Keep the default confirmation and recovery links using `{{ .ConfirmationURL }}`. Set up SMTP for real delivery. See [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords) and [redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls).
5. Leave `AUTH_GOOGLE_ENABLED=false` unless you configure Google in Supabase. Register the callback shown by Supabase (typically `https://<project>.supabase.co/auth/v1/callback`) as Google's authorized redirect URI. Store the Google client ID and secret in Supabase, enable the provider and then set the flag to `true`.
6. Restart the app after configuration changes and rebuild production deployments. Register a test account and open the verification link in the same browser that started the request. Do the same for password resets. The PKCE flow needs the original browser's verifier. Request a fresh link if the first has expired.

### Session and data boundaries

The [server auth client](src/auth/server.ts) uses HTTP-only, SameSite Lax cookies with Secure on HTTPS. [Proxy](src/proxy.ts) refreshes sessions and redirects guests. Server pages, actions and data access check the verified Supabase user again. The [callback](src/app/auth/callback/route.ts) exchanges the code, validates the internal destination and issues a signed ten-minute recovery cookie only for a recovery flow. Keep personalized responses out of shared caches. See [Supabase server-side authentication](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs).

[Row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) restricts customer reads to the owner. Customers can edit their profile and add or remove their bookmarks. Orders, story access, roles and verified connections are read-only to them. Missing role assignments default to `customer`. A trusted database operator [provisions the first owner](docs/admin.md#first-owner). The owner assigns staff roles. Registration metadata never grants privileges.

## Telegram setup

Follow the [BotFather, channel and worker guide](docs/telegram.md). Configure TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME, TELEGRAM_WEBHOOK_SECRET and TELEGRAM_WORKER_SECRET on the server. Use separate random secrets, HTTPS and a dedicated test bot. Run `npm run telegram:setup` once per webhook deployment and schedule the [one-shot lifecycle worker](docs/lifecycle.md) every 30 seconds. Verify each private channel in Admin before activating its plans. See [Telegram settings](http://localhost:3000/account/telegram) to begin a ten-minute connection challenge. Match the ID shown by the bot before confirming.

## Razorpay website checkout

Use an isolated test deployment and a separate Supabase project for production. Apply migrations through [202612270001_launch.sql](supabase/migrations/202612270001_launch.sql). The first gateway order pins the database to its mode. Test entitlements and jobs must stay isolated from production delivery.

### Merchant setup and Test Mode

1. Create a merchant account at the [Razorpay Dashboard](https://dashboard.razorpay.com/). Verify the account, enter the legal business and settlement bank details, supply the requested identity, address and business documents and finish the KYC steps shown for the business. Submit the website, content model, prices, contact details, delivery, cancellation, refund, privacy and terms pages for review. Confirm the business has distribution rights to the stories.
2. Select **Test Mode**. In Account & Settings, open [API Keys](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/) and generate a test key pair. Store the secret immediately in a server secret manager. Configure automatic capture for the account. An authorization alone does not unlock access.
3. In addition to the Supabase variables above, provide the following in the server environment. Replace the example origin with the exact deployment origin, with no trailing slash. Generate a separate webhook secret, for example with `openssl rand -hex 32`. Restart the server after changes.

```dotenv
SITE_URL=https://test.example.com
RAZORPAY_MODE=test
RAZORPAY_KEY_ID=rzp_test_REPLACE
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
RAZORPAY_LIVE_APPROVED=false
```

4. In the matching Dashboard mode, open Webhooks and register `https://test.example.com/api/webhooks/razorpay` with the same webhook secret. Subscribe to `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed` and `refund.failed`. Add all six [dispute events](docs/lifecycle.md#payment-recovery-and-disputes). Use a publicly reachable HTTPS staging origin. Preserve the exact body and signature and event ID headers at the proxy. Limit request size to 256 KiB and rate-limit traffic at the edge. Monitor delivery errors. [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test/) explains signing and retries.
5. Sign in with a test account. Choose a paid plan, review the coupon and terms, then select **Pay with Razorpay**. Follow [Standard Checkout testing instructions](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) with official test instruments. Try success, failure, dismissal and retry. The hosted form controls available UPI apps, cards, wallets and net banking. Never enter real banking data in tests or log payment payloads. Only the public key ID, order ID and checkout display fields go to the widget.
6. Confirm a captured payment in both dashboards, check one receipt in Purchase history, one grant job per item and the expected Telegram delivery state. Close the browser before callback on a second order and verify webhook recovery. Replay a delivery and confirm counts remain stable. In **Admin → Payments**, reconcile and issue partial then remaining refunds only on test purchases. Verify the refund states and the resulting access. Test a failed refund and monitor pending refunds before retrying.

### Operations and troubleshooting

- Missing keys, mismatched prefixes, identical API and webhook secrets or incomplete Supabase configuration disable checkout with Razorpay. Free checkout remains separate. Never use client-prefixed environment variables for payment secrets.
- A pending order can be cancelled before starting payment and expires after 30 minutes. Once payment starts, the reservation remains locked while a gateway order can still be paid. Closing the widget leaves the order in Purchase history. Reopen that order to check or retry. A timeout during creation triggers lookup by the original receipt. If no matching order can be found, escalate for manual provider investigation. Do not release reservations or create a second charge on an ambiguous result.
- **Payment under verification** means the server has not confirmed capture. Check automatic capture, mode, account, currency and amount. Use **Admin → Payments → Details → Reconcile with Razorpay**. Reconciliation reads the provider API. It cannot force payment. Review long-running processing orders and unresolved requests regularly. Customer polling stops after five checks. There is no scheduled background reconciler.
- A webhook 401 indicates a signature failure. Check the correct mode, secret and unmodified bytes. A 503 requests redelivery after configuration or processing failure. Inspect the event ID, delivery log and private gateway_events entries with no processed_at. Reconcile the order and replay the event after fixing the cause. Verified events store a digest and references without raw customer payment data. Plan secret rotations around outstanding deliveries.
- Owners, administrators and finance staff can reconcile and refund. Refunds require a reason, explicit confirmation and an amount in minor units. After an interruption, reconcile first and reopen the record. Retry only the original unresolved request, which reuses the same body, receipt and [refund idempotency key](https://razorpay.com/docs/api/refunds/create-normal/). Verify regional support for this feature before activation. Pending requests block overlapping refunds. Processed partial refunds retain access. Full refunds revoke only the order's grants and queue a membership recheck. Keep reasons free of banking data. The printable receipt records capture and refunds and is not a tax invoice.
- Order creation and capture use the frozen purchase conditions, integer totals and reserved discount. The service validates the signature against the stored gateway order ID for browser callbacks and retrieves authoritative payment data for every settlement. The database serializes capture, coupon retention, entitlement activation and job creation. The [provider adapter](src/payments/razorpay.ts) uses the official Node SDK and a server-side HTTPS request for the per-refund idempotency header.

### Live activation checklist

Keep live mode disabled until merchant approval, KYC, test sign-off, delivery readiness and business review of the [Razorpay terms](https://razorpay.com/terms/) and applicable digital content policies. Get explicit approval for the business model. Confirm real bot delivery with test channels before launching. Digital goods offered inside bots or Mini Apps require [Telegram Stars](https://core.telegram.org/bots/payments-stars) with XTR. Keep the website payment flow independent and do not direct in-app buyers to Razorpay.

After approval, provision a clean production database, an HTTPS production SITE_URL, separate live credentials and a separately registered live webhook. Use a production build with `RAZORPAY_MODE=live`, a matching `rzp_live_` key and separate `RAZORPAY_LIVE_APPROVED=true`, `TELEGRAM_SALES_REVIEWED=true` and `LAUNCH_APPROVED=true` authorizations. Verify capture settings and monitor reconciliation and fulfillment. Never copy test purchases into production.

## Development checks

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Generate route types and run TypeScript without emitting JS |
| `npm run lint` | Run ESLint, including Next.js and accessibility rules |
| `npm run format` | Reformat source, configuration and tests with Prettier |
| `npm run build` | Compile, typecheck and prerender the app |
| `npm run test:db` | Create an isolated PostgreSQL cluster and test migrations, RLS, transactions and concurrency |
| `npm run test:stack` | Run the disposable Linux integration suite, responsive checks and local measurements |
| `npm run test:local` | Run local integration tests on a separately prepared fixture |
| `npm run check:runtime` | Check the current runtime configuration |
| `npm run test:config` | Verify isolation and release controls |
| `npm run test:preview` | Read-only deployment checks with a protected PREVIEW_URL |
| `npm run monitor` | Check availability and worker health using the read-only monitoring bearer |
| `npm run check:config` | Check launch configuration without printing values or contacting providers |
| `npm run measure` | Measure an existing local production server on port 3210 |
| `npm test` | Exercise the production build in Chromium using Playwright |

Use either the local demo or an isolated Supabase project containing the development seed for the browser suite. Build before testing. Install Chromium once with `npx playwright install chromium` or use an existing installation with `CHROMIUM_PATH=/usr/bin/chromium npm test`. Tests start the app on port 3210 and can reuse an existing local production server. Restart that server after changing the build.

The suite covers viewport widths 320, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920 and 2560 px. It checks hero changes, overflow, navigation, all story routes, unknown slugs, filters, URL restoration, pagination, sorting, live price updates, offer details, local bookmarks, keyboard focus, audio metadata, playback, failed audio recovery and axe scans. Automated checks still need to be supplemented with real-device and assistive technology testing before release.

The account tests cover protected routes, invalid cookies, redirect validation, plan retention, password controls and access expiry. The full email workflow is opt-in. Use an isolated local Supabase stack with a loopback `SUPABASE_URL` starting with `http://127.0.0.1:`, `SITE_URL=http://127.0.0.1:3210`, the callback allowed for that origin and a local SMTP sink writing the latest HTML message to a file. Export the app variables and `SW_TEST_INBOX` with that file path before running `npm test`. The test creates a disposable account, follows the verification and recovery links, checks bookmarks and settings, signs out and checks both old and new passwords. Never point the inbox test at real mail.

For `npm run test:db`, use a non-root account with PostgreSQL 15+ binaries on PATH, Bash and `pg_trgm`. On Debian with PostgreSQL 17, run `PATH=/usr/lib/postgresql/17/bin:$PATH npm run test:db`. The [runner](supabase/tests/run.sh) creates a disposable cluster with two test users. It runs [policy tests](supabase/tests/customer_policies.sql), [commerce tests](supabase/tests/commerce.sql) and separate concurrent sessions. It does not use a hosted database.

## Project map

| Location | Responsibility |
| --- | --- |
| `src/app/` | Routes, shared layout, metadata, loading skeletons, error boundary and 404 |
| `src/auth/`, `src/proxy.ts` | Supabase server sessions, form actions, route protection and redirect validation |
| `src/account/`, `src/app/account/` | Authenticated data access, account pages, saved stories and profile actions |
| `supabase/`, `tests/account.spec.ts` | Migration, policy checks and account browser tests |
| `src/styles/` | Tailwind theme tokens, shared controls, hero, collections, dialogs and responsive layouts |
| `src/domain/catalog.ts` | Public catalog types, genres, currency and duration formatting, plan pricing, discount calculation and query serialization |
| `src/backend/` | Public catalog, typed Data API, staff authorizations and server-only commerce |
| `src/domain/filters.ts` | Query parsing, facet validation and price bounds |
| `src/data/catalog.ts` | Local demo stories, collections, plans and offers |
| `src/data/search.ts` | Demo filtering, sort orders, pagination and related titles |
| `src/data/transcripts.json` and `second-preview.json` | Original sample scripts |
| `src/components/Shell.tsx` | Shared navigation, footer, library and mobile menu |
| `src/components/Explore.tsx` | Search, URL updates, filters and catalog results |
| `src/components/Storefront.tsx` | Homepage sections, offers and genre shortcuts |
| `src/components/Hero.tsx` | Manually controlled featured carousel |
| `src/components/Stories.tsx` | Reusable cards, save controls and scrollable collections |
| `src/components/Dialogs.tsx` | Native modal and filter drawer |
| `src/components/Plans.tsx` | Dynamic plan selection, summary and purchase notice |
| `src/components/Player.tsx` | Custom audio controls, track list, transcripts and preview dialog |
| `src/app/api/library/route.ts` | Read-only lookup of published bookmarks in batches of up to 24 IDs |
| `src/components/library.ts` | Device-local bookmarks with storage events and in-memory fallback |
| `public/art/` and `public/previews/` | Original WebP art and public MP3 samples |
| `tests/home.spec.ts` and `tests/catalog.spec.ts` | Browser regression and accessibility checks |

## Preview content

The demo includes 13 sample stories with development-only metadata, offers and prices. The story language can be Hindi or English. All 14 synthetic preview tracks are in English. No author or full-series narrator is attributed without a source. The sample catalog includes God King Emperor with 1,600 episodes and an example ₹130 plan. The fixture helper takes whole rupees and converts them to integer paise for the domain model. Each plan carries its own duration in days. No timer starts when a plan is selected.

The artwork comes from the built-in image generation tool. See [the prompts](docs/artwork.md). Portrait covers are about 4:5. Wide featured illustrations position the main subject near 70% of the width so that the phone crop preserves the face. The original English excerpts use synthetic narration rendered locally with Piper and the [LJ Speech medium voice](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/medium). The MP3 files and transcripts are included, so no speech engine is needed at runtime. DM Sans and Cinzel are served locally through Fontsource.

Guest bookmark controls save story IDs under `storywallah:saved:v1` in browser storage. Clearing site data removes bookmarks. When storage is unavailable, bookmarks last for the current page session. Guest bookmarks remain separate from account saves. Neither kind of bookmark grants access.

## Integration boundaries for later phases

- Use the server-side role guards for all staff screens. Keep payment secrets, bot configuration and private channels off the client.
- Verify Test Mode payments and refunds, delivery readiness, and approved payment policies before enabling live charges.
- Monitor Telegram worker retries and verify that overlapping purchases retain access.
- Configure verified support contacts, notification delivery, approved policies and real content before launch.
