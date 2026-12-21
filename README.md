<h1 align="center">
  <a href="https://storywallah-preview.vercel.app/">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/storywallah-still.webp">
      <img src="docs/readme/storywallah.webp" width="100%" alt="StoryWallah — Audio story platform. Three floating books show Queen of Frost, God King Emperor and Rage Protocol.">
    </picture>
  </a>
</h1>

<p align="center">
  <a href="https://storywallah-preview.vercel.app/stories"><img src="docs/readme/listen.svg" alt="Explore catalog"></a>
  <a href="#quick-start"><img src="docs/readme/start.svg" alt="Quick start"></a>
  <a href="#documentation"><img src="docs/readme/guides.svg" alt="Documentation"></a>
</p>

**StoryWallah** is a full-stack platform for serialized audio fiction. Listeners can hear an opening scene, bookmark a series and compare access plans. Publishers use a separate staff portal to upload audio, set prices, manage orders and deliver episodes through private Telegram channels.

**[Public preview](https://storywallah-preview.vercel.app/)** · Browse 13 sample stories and play 14 English audio clips without an account. The preview is read-only. **Live sales are off.**

## Listen to the opening scene

> The night they buried the emperor, a boy arrived at the city gates. He wore no shoes. He carried no sword.

Open [**God King Emperor**](https://storywallah-preview.vercel.app/stories/god-king-emperor) and press **Play preview** to hear what happens next. Switch from *The crown* to *The oath*, follow the transcript or keep listening while browsing the catalog.

[![StoryWallah on desktop and mobile. The homepage features God King Emperor, while the phone shows its audio player, transcript and access plans.](docs/readme/storefront.webp)](https://storywallah-preview.vercel.app/stories/god-king-emperor)

<p align="center">
  <a href="https://storywallah-preview.vercel.app/stories/queen-of-frost">Queen of Frost</a> &nbsp; · &nbsp;
  <a href="https://storywallah-preview.vercel.app/stories/god-king-emperor">God King Emperor</a> &nbsp; · &nbsp;
  <a href="https://storywallah-preview.vercel.app/stories/rage-protocol">Rage Protocol</a>
</p>

## Quick start

Use **Node.js 22** and npm. A fresh checkout runs the sample catalog locally without API keys.

```sh
git clone https://github.com/eunemi/StoryWallah.git
cd StoryWallah
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) or try [Hindi fantasy from ₹100 to ₹150](http://localhost:3000/stories?genre=Fantasy&language=Hindi&min=100&max=150&sort=low). The demo supports search, previews, device bookmarks and cart selections. [Enable Supabase](#enable-supabase) for accounts, staff roles and persistent orders.

<details>
<summary><strong>Search parameters and sample data</strong></summary>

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

The sample catalog includes Hindi and English titles. All 14 clips use English synthetic narration. Prices and episode counts are examples. The 1,600-episode listing for *God King Emperor* includes two playable excerpts.

See the [sample catalog](backend/data/catalog.ts), [transcripts](backend/data/transcripts.json), [second excerpt](backend/data/second-preview.json), [artwork notes](docs/artwork.md) and [Piper voice](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/medium). The app serves DM Sans and Cinzel locally through Fontsource. The [3D banner](docs/readme/storywallah.webp) uses the project's [cover art](public/art/) and has a [still version](docs/readme/storywallah-still.webp).

</details>

## From preview to private access

| Experience | What happens |
| :--- | :--- |
| **Discover** | Search by title, genre or language. Filter by status and price, then share a URL that keeps the filters. |
| **Listen** | Switch tracks, change playback speed, seek, mute and read transcripts. The mini-player keeps a preview playing between pages. |
| **Collect** | Bookmark stories on a device or sync them after signing in. The library tracks purchased access, expiry dates and renewals. |
| **Purchase** | Choose a plan or bundle, apply an offer and review the total. The server verifies payment before granting paid access. |
| **Receive** | Link a Telegram account, confirm the identity shown by the bot and request a personal invitation to eligible channels. |
| **Publish** | Staff can preview drafts, upload covers and audio, configure plans, resolve tickets and review payment history. |

<details>
<summary><strong>Customer accounts, bookmarks and access plans</strong></summary>

- Sign in with a verified email or Google when configured. Starting from an available plan returns the listener to the same story and plan after login.
- Guest bookmarks live in browser storage under `storywallah:saved:v1`. They remain separate from account saves. Clearing site data removes guest bookmarks. Bookmarks never grant paid access.
- Each plan defines a price, episode range and duration. The cart stores integer amounts in minor currency units. Selecting a plan does not start the access clock.
- Purchase history separates payment status from delivery status. Eligible captured orders include a printable receipt. Listeners can renew eligible plans in **My Library**.
- Account settings cover profile details, language, password recovery and notification preferences. The account also includes notifications and support tickets.

[Catalog screenshot](docs/screenshots/phase02-catalog-desktop.jpg) · [Desktop story](docs/screenshots/phase02-emperor-desktop.jpg) · [Mobile story](docs/screenshots/phase02-emperor-mobile.jpg)

</details>

### Staff portal

Open the [protected staging portal](https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app/admin/login) or use [local staff sign-in](http://localhost:3000/admin/login). Staging requires Vercel access. The storefront and portal share a Supabase session. The server checks the staff role before opening each section.

| Role | Responsibility |
| :--- | :--- |
| Owner | All sections, including staff assignments |
| Administrator | Daily operations across all sections except staff assignments |
| Content | Stories, categories, media and homepage sections |
| Finance | Pricing, offers, bundles, payments, orders and analytics |
| Support | Customer and order lookup, access records and ticket replies |

New accounts start as customers. After [provisioning the first owner](ADMIN_USER_GUIDE.md#first-owner), the owner can open **Staff roles**, verify a user's identity, choose **Manage**, assign a role and record a reason. See the [staff guide](docs/admin.md) for publishing and access controls.

## Architecture

![The React storefront and staff portal share one Next.js server. Server actions and API routes connect to Supabase, Razorpay and Telegram.](docs/readme/architecture.svg)

**Next.js 16** · **React 19** · **TypeScript** · **Tailwind CSS 4** · **PostgreSQL** · **Playwright**

The [frontend](frontend/) and [backend](backend/) live in separate folders at the repository root. Both run in one Next.js app. Run npm commands from the root and keep the Vercel Root Directory set to the repository root.

A paid order travels through three steps. The server records the agreed price and plan, verifies the payment against Razorpay, then records access and queues delivery. The [scheduled worker](docs/lifecycle.md#install-the-scheduler) handles Telegram membership, expiry and retries.

<details>
<summary><strong>Source map and module boundaries</strong></summary>

Imports use `@/frontend/*` for UI, `@/backend/*` for server code and `@/shared/*` for shared types and helpers. [TypeScript paths](tsconfig.json) map these names to the folders below.

| Location | Responsibility |
| --- | --- |
| [frontend](frontend/) | React components, forms, hooks, browser storage and [styles](frontend/styles/). Start with the [storefront](frontend/components/Storefront.tsx) or [audio player](frontend/components/Player.tsx). |
| [backend](backend/) | Server Actions, database access, authentication, API handlers, payments, Telegram, automation and demo data. |
| [src/shared](src/shared/) | Types, schemas, templates and pure helpers such as [catalog formatting](src/shared/domain/catalog.ts) and [filters](src/shared/domain/filters.ts). |
| [src/app](src/app/) | Next.js pages, layouts, metadata, error boundaries and route entry points. [Proxy](src/proxy.ts) and [instrumentation](src/instrumentation.ts) live directly under `src/`. |
| [supabase](supabase/) | Database migrations, policies and SQL tests. |
| [public](public/) | Artwork, audio previews and other static assets. |
| [scripts](scripts/) and [tests](tests/) | Operational tools, configuration checks and Playwright tests. |

For example, the cart uses [Basket.tsx](frontend/cart/Basket.tsx) for the UI, [actions.ts](backend/cart/actions.ts) and [service.ts](backend/cart/service.ts) for server operations, and [model.ts](src/shared/cart/model.ts) for shared definitions.

Keep database clients and secrets in server-only modules. Client Components can import Server Actions and type-only definitions from the backend. Shared modules must remain independent of the UI, routing and backend.

</details>

## Enable Supabase

For accounts and staff access, use a dedicated development project. Read the [environment guide](ENVIRONMENT_SETUP.md) and [migration notes](docs/backend.md#installation-and-upgrades) before connecting an existing database.

```sh
# Run once in a fresh checkout
cp .env.example .env.local
```

1. Set `SITE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `AUTH_SECRET`. Keep secrets on the server and the local environment file out of Git.
2. Apply [migrations](supabase/migrations/) in filename order. Optionally load the [development seed](supabase/seeds/development.sql) once in a fresh development database.
3. Enable email confirmation, allow the callback for the exact origin and optionally [configure Google sign-in](ENVIRONMENT_SETUP.md#google-sign-in-on-staging).
4. Restart the app and verify a test account in the same browser. Follow the [owner guide](ADMIN_USER_GUIDE.md) for staff access.

<details>
<summary><strong>Origin, email and session settings</strong></summary>

- Use an origin without a trailing slash, such as `http://localhost:3000`. Set `SITE_URL` to the browser origin before building a deployment. Use HTTPS and set `ALLOW_DEMO_CATALOG=false` when deploying.
- Generate `AUTH_SECRET` with `openssl rand -hex 32` and keep it consistent across instances. Use a publishable key starting with `sb_publishable_`. Keep the service role key private and `sw_private` outside the Data API.
- Set the Supabase Auth Site URL to `SITE_URL`. Allow the callback with its query string, for example `http://localhost:3000/auth/callback**` in development. Allow only trusted origins. Keep `{{ .ConfirmationURL }}` in confirmation and recovery emails. Configure SMTP for delivery.
- Passwords require 10–128 characters with a letter and a digit. Open confirmation and recovery links in the original browser so the PKCE verifier is available. Request a fresh link if one expires.
- Google sign-in requires both the app flag and the Supabase provider. Rebuild deployments after configuration changes.

### Session and data boundaries

The [server auth client](backend/auth/server.ts) uses HTTP-only, SameSite Lax cookies with Secure on HTTPS. [Proxy](src/proxy.ts) refreshes sessions and redirects guests. Server pages, actions and data access check the verified Supabase user again. The [callback](src/app/auth/callback/route.ts) exchanges the code, validates the internal destination and issues a signed ten-minute recovery cookie only for a recovery flow. Keep personalized responses out of shared caches. See [Supabase server-side authentication](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs).

[Row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) restricts customer reads to the owner. Customers can edit their profile and add or remove their bookmarks. Orders, story access, roles and verified connections are read-only to them. Missing role assignments default to `customer`. A trusted database operator [provisions the first owner](docs/admin.md#first-owner). The owner assigns staff roles. Registration metadata never grants privileges.

[Password authentication](https://supabase.com/docs/guides/auth/passwords) · [Redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls) · [Private storage](docs/storage.md)

</details>

## Razorpay website checkout

Keep website checkout in **Test Mode** and use an isolated database. The first gateway order pins the database to its mode. Follow the [payment setup guide](PAYMENT_SETUP.md) and verify capture, signed webhooks, reconciliation and refunds before considering live sales.

<details>
<summary><strong>Merchant setup, webhook events, payment recovery and refunds</strong></summary>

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
- Order creation and capture use the frozen purchase conditions, integer totals and reserved discount. The service validates the signature against the stored gateway order ID for browser callbacks and retrieves authoritative payment data for every settlement. The database serializes capture, coupon retention, entitlement activation and job creation. The [provider adapter](backend/payments/razorpay.ts) uses the official Node SDK and a server-side HTTPS request for the per-refund idempotency header.

### Live activation checklist

Keep live mode disabled until merchant approval, KYC, test sign-off, delivery readiness and business review of the [Razorpay terms](https://razorpay.com/terms/) and applicable digital content policies. Get explicit approval for the business model. Confirm real bot delivery with test channels before launching. Digital goods offered inside bots or Mini Apps require [Telegram Stars](https://core.telegram.org/bots/payments-stars) with XTR. Keep the website payment flow independent and do not direct in-app buyers to Razorpay.

After approval, provision a clean production database, an HTTPS production SITE_URL, separate live credentials and a separately registered live webhook. Use a production build with `RAZORPAY_MODE=live`, a matching `rzp_live_` key and separate `RAZORPAY_LIVE_APPROVED=true`, `TELEGRAM_SALES_REVIEWED=true` and `LAUNCH_APPROVED=true` authorizations. Verify capture settings and monitor reconciliation and fulfillment. Never copy test purchases into production.

</details>

## Telegram setup

Follow the [BotFather, channel and worker guide](docs/telegram.md). Configure TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME, TELEGRAM_WEBHOOK_SECRET and TELEGRAM_WORKER_SECRET on the server. Use separate random secrets, HTTPS and a dedicated test bot. Run `npm run telegram:setup` once per webhook deployment and schedule the [one-shot lifecycle worker](docs/lifecycle.md) every 30 seconds. Verify each private channel in Admin before activating its plans. See [Telegram settings](http://localhost:3000/account/telegram) to begin a ten-minute connection challenge. Match the ID shown by the bot before confirming.

## Development checks

Stop the development server first. To run the optimized app, use `npm run build` followed by `npm start`. To test a local production build, run the following from the project root.

```sh
npm run test:config
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm test
```

<details>
<summary><strong>All commands, browser coverage and disposable integration tests</strong></summary>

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

</details>

## Documentation

| I want to… | Start here |
| :--- | :--- |
| Set up an environment | [English](LAUNCH_EN.md) · [हिंदी](LAUNCH_HI.md) · [Variables](ENVIRONMENT_SETUP.md) |
| Publish a series | [Owner setup](ADMIN_USER_GUIDE.md) · [Staff guide](docs/admin.md) · [Media uploads](docs/storage.md) |
| Work on the backend | [Database](docs/backend.md) · [Cart and orders](docs/checkout.md) · [Payments](PAYMENT_SETUP.md) |
| Connect Telegram | [Bot setup](TELEGRAM_SETUP.md) · [Private channels](docs/telegram.md) · [Renewals and expiry](docs/lifecycle.md) |
| Prepare a release | [Deployment](DEPLOYMENT_GUIDE.md) · [Security and recovery](SECURITY_REPORT.md) · [Launch checklist](LAUNCH_CHECKLIST.md) |

**Release status** · [Protected staging](https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app) is for testing. Review the [readiness report and remaining blockers](PRODUCTION_READINESS_REPORT.md) before enabling commercial sales.

<p align="center">
  <a href="https://storywallah-preview.vercel.app/">Open StoryWallah</a> &nbsp; · &nbsp;
  <a href="#quick-start">Quick start</a> &nbsp; · &nbsp;
  <a href="#architecture">Architecture</a>
</p>
