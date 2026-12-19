# StoryWallah

Phase 07 adds [database carts, offers, checkout and renewals](docs/checkout.md). Phase 06 added [private Supabase Storage, direct uploads and media publishing](docs/storage.md) to the [staff dashboard](docs/admin.md) at [/admin](http://localhost:3000/admin) and connected the Next.js storefront and customer accounts to Supabase PostgreSQL. The [backend guide](docs/backend.md) covers migrations, roles, catalog management, pricing, order transactions, channel restrictions and verification. Live payments and Telegram delivery remain disabled.

## What’s available

- [Home](http://localhost:3000/) features four stories, genre shortcuts, collections, bookmarks and sample offers.
- [Explore Stories](http://localhost:3000/stories) supports title, genre and language search, price bounds, story status, sorting, result counts, empty states and a mobile filter drawer. Eight results are returned per page.
- [God King Emperor](http://localhost:3000/stories/god-king-emperor) in the development catalog demonstrates a 1,600-episode title, a ₹130 monthly offer, two English previews, time-based access plans and related stories. Each of the 13 published stories has its own URL, metadata, FAQs and plan selection. Unknown slugs return HTTP 404.
- The desktop summary and mobile purchase bar update as plans change. Add a plan or [offer](http://localhost:3000/offers) to the [cart](http://localhost:3000/cart), then sign in for [checkout](http://localhost:3000/checkout). Positive totals create pending orders. Validated zero totals use separate fulfillment.
- Preview controls include play, pause, seek, replay, volume, mute, speed, track selection and transcripts. Previews support a persistent mini-player and verified uploads from private storage. Legacy local files and public catalog URLs remain supported. Unconfigured tracks show an unavailable state and failed loads can be retried.
- [Sign in](http://localhost:3000/login), [registration](http://localhost:3000/register), email verification, password recovery and optional Google sign-in share the storefront design. Signing in from a plan returns you to that story with the available plan selected.
- [Account](http://localhost:3000/account) shows active and expired access counts, orders, Telegram status and saved stories. Open the account menu on phones or use the desktop sidebar.
- [My Library](http://localhost:3000/account/library) shows purchased access. [Purchase history](http://localhost:3000/account/orders) shows payment and delivery states. Both use server records and start empty. Eligible purchases support renewal from the library. Receipt downloads and Telegram changes are unavailable.
- [Saved stories](http://localhost:3000/account/saved) sync across signed-in sessions. [Settings](http://localhost:3000/account/settings) includes a display name, a choice of avatars, read-only verified email, a password reset link, language and notification preferences. Preferences are stored. Notification delivery is pending. [Support](http://localhost:3000/account/support) offers self-service help.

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

The [Telegram page](http://localhost:3000/account/telegram) is a preview. For Phase 09, issue a random 32-byte token on the authenticated server, invalidate earlier outstanding challenges and store only its SHA-256 digest in `sw_private.telegram_link_tokens`. Challenges expire within ten minutes. Verify the bot event and Telegram numeric sender ID, require account-owner confirmation, then consume the unexpired unused challenge and create the connection atomically. The schema enforces one connection per customer and Telegram ID. Require fresh authentication for disconnect or reconnect. Never accept a username as proof. No pairing endpoints, bot or channel invitations are enabled.

## Development checks

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Generate route types and run TypeScript without emitting JS |
| `npm run lint` | Run ESLint, including Next.js and accessibility rules |
| `npm run format` | Reformat source, configuration and tests with Prettier |
| `npm run build` | Compile, typecheck and prerender the app |
| `npm run test:db` | Create an isolated PostgreSQL cluster and test migrations, RLS, transactions and concurrency |
| `npm test` | Exercise the production build in Chromium using Playwright |

Use either the local demo or an isolated Supabase project containing the development seed for the browser suite. Build before testing. Install Chromium once with `npx playwright install chromium` or use an existing installation with `CHROMIUM_PATH=/usr/bin/chromium npm test`. Tests start the app on port 3210 and can reuse an existing local production server. Restart that server after changing the build.

The suite covers viewport widths 320, 375, 390, 768, 1024, 1440 and 1920 px. It checks hero changes, overflow, navigation, all story routes, unknown slugs, filters, URL restoration, pagination, sorting, live price updates, offer details, local bookmarks, keyboard focus, audio metadata, playback, failed audio recovery and axe scans. Automated checks still need to be supplemented with real-device and assistive technology testing before release.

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
- Supply a verified payment provider adapter, authenticated webhook handling, reconciliation and refund processing before enabling live charges. Pricing and access are recomputed from database records.
- Add Telegram bot verification, membership checks, queue workers and retry handling before granting or revoking access. Recheck overlapping grants at removal time.
- Configure verified support contacts, notification delivery, approved policies and real content before launch.
