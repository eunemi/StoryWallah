# StoryWallah production readiness · Phase 12

## Latest staging check

[Public catalog](https://storywallah-preview.vercel.app) · [Protected branch](https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app) · [Vercel build](https://vercel.com/arya-s-projects-fb726185/storywallah/9P9azTALzD6T1te7QkiwNS2xcb3j) · [हिंदी सेटअप गाइड](LAUNCH_HI.md)

The CLI deployed the local frontend/backend reorganization from a working tree based on `af0ba23`. That Git commit alone does not reproduce this deployment. The branch has a stable Preview SITE_URL. Only the read-only public alias has a protection exception. Keep it pinned and remove its exception before assigning a private build. Temporary CLI automation access was revoked.

The public origin passed 20 browser checks at four widths, the admin redirect and an unauthenticated health check (401). Mobile playback, transcript opening and search to story navigation passed. The separate [protected staging deployment](https://vercel.com/arya-s-projects-fb726185/storywallah/6Z9D2JqLyXrBgcYVigEZ61TndKnK) now uses a sensitive server key scoped to Preview on `codex/phase-12`. Login and registration controls were enabled, the guest cart loaded without errors and the library API returned 200. A verified email account signed in and received the one-time staging Owner role. The audit record and dashboard, staff, activity and settings permissions were verified in the staging database. The production hostname returned 404 and the project had zero Production environment variables. Keep sales disabled.

The [Google sign-in build](https://vercel.com/arya-s-projects-fb726185/storywallah/5KEEE1y69V7pQCt5eH7UGE5xzRuk) is on the protected branch. The application checks both its branch flag and Supabase's Google provider status. Email login and registration remained enabled while the provider was off, and the deployed cancellation callback preserved the Admin return path. A disposable Supabase instance verified the PKCE redirect from both forms with a simulated Google account picker. Complete the [provider setup and real account test](ENVIRONMENT_SETUP.md#google-sign-in-on-staging) before relying on Google sign-in.

## Earlier Phase 12 deployment

**Staging is available. Hold production sales.** [Preview](https://storywallah-8st73fhtz-arya-s-projects-fb726185.vercel.app) · [Admin entry](https://storywallah-8st73fhtz-arya-s-projects-fb726185.vercel.app/admin) · [Tested revision](https://github.com/eunemi/StoryWallah/commit/552188245d39f36f77859e132da5719811e8a206) · [Launch gates](LAUNCH_CHECKLIST.md).

The Vercel project is protected. Sign in with the authorized Vercel account. An initial deployment request without an explicit target was classified as production and canceled before release. Subsequent deployments used the staging target. The production branch remains unchanged. No commercial activation, real payment, paid subscription or custom domain purchase occurred. Temporary Vercel share access was used for automated testing. The protected URLs above omit access tokens.

| Area | Verified | Still required |
| --- | --- | --- |
| Vercel | Node 22 staging deployment reached READY. Protected URL and read-only catalog with indexing disabled. | Stable callback origin, verified commercial plan, DNS and TLS on an owner-provided domain if desired. |
| Supabase | Created storywallah-staging in ap-south-1 at a $0 monthly quote. Inspected empty schema, applied 12 versioned files, checked two private buckets, 55 policy entries and no application tables without RLS. Loaded 13 sample titles, 26 plans and zero orders. The older unrelated project was untouched. | Separate production database, independent media copies, restore rehearsal and operational ownership. |
| Authentication and Admin | Anonymous admin request landed on login. Local Auth confirmed email, recovery, role isolation, owner bootstrap and approved policy publication. | Add the Preview-only server key and configure callbacks, custom SMTP and verified owner. Google optional. No hosted owner was created. |
| Media | Synthetic signed uploads, rejection tests and restored object metadata passed locally. | Verify staging uploads, thumbnails, TUS, playback and separate byte-level backup. |
| Razorpay | Disabled. Local signatures, failure, capture, refund, dispute and replay checks use fixtures. | Merchant account, KYC, platform eligibility, Test Mode and webhook evidence. |
| Telegram | Mocked API and transactional tests passed. Generic notices default on. | Dedicated bot, private test channels, permissions, actual invitations, removal and renewed entry, and digital-goods approval. |
| Scheduling | Enabled Cron and pg_net in staging. A temporary probe succeeded and was removed. The persistent staging sweep runs every 30 seconds. Observed 13 successful database runs and zero failures in the sampled history. | Secure full HTTP worker and webhook routes, provider credentials, authenticated dispatch and independent alerts. The database sweep never reports external delivery success. |
| Monitoring | Sanitized events and independent probe implemented. Local home 200 in 49 ms, unauthorized probe 401 in 6 ms and authorized probe 204 in 5 ms. Hosted unauthenticated probe returned 401. | Enable external alerts, complete the privileged health check and test alert routing. |
| Recovery | Disposable custom dump restored into a second DB. Matching counts for 14 stories including a test draft, one entitlement, nine storage records, 55 policies, one synthetic owner and one policy page. | Customer data, hosted recovery and media byte restoration were outside the rehearsal. |

## Current verification evidence

- `npm run test:config` passed four controls. `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:db` and `git diff --check` passed. npm audit returned zero known vulnerabilities. [Security notes](SECURITY_REPORT.md) cover Gitleaks, Supabase advisors and residual risk.
- `npm test -- --workers=2` passed 39 cases, skipping 11 fixture-dependent cases. `npm run test:stack` passed all 15 tests including those 11. The combined suite covered 50 distinct Playwright cases, with 51 routes at 14 sizes and no document overflow above one pixel. These are Chromium checks.
- `npm run test:preview` passed 20 deployed page checks plus admin redirect and protected health checks. Measured median navigation responseStart across five paths per width was 333 ms at 375 px, 39 ms at 820 px, 56 ms at 1280 px and 62 ms at 1920 px. One browser session ran the sizes in order. Cache warmth, region and network affect these numbers. No field data or real-device result is claimed.
- The final loopback measurement showed 159 KiB JavaScript at both widths. Median LCP was 148 ms at 390 px and 196 ms at 1440 px. These are local results.
- The first GitHub Actions run hit a 30-second checkout timeout. The revised test waits for the guest merge, has bounded action timeouts and runs the full two-order journey with a larger overall budget. [Verification run](https://github.com/eunemi/StoryWallah/actions/runs/50616745507) passed on the deployed revision, including the disposable stack and restore job.
- `npm run check:config` correctly fails without commercial settings. No combined payment → invitation → membership → expiry → renewal journey has passed against live services. Keep all three approval flags false.

See [deployment and costs](DEPLOYMENT_GUIDE.md), [environment setup](ENVIRONMENT_SETUP.md), [owner provisioning](ADMIN_USER_GUIDE.md), [Telegram](TELEGRAM_SETUP.md) and [payments](PAYMENT_SETUP.md).

---

## Archived Phase 11 evidence

The remainder records the earlier local audit. Phase 12 supersedes its deployment status and health credential. Use HEALTH_CHECK_SECRET for current monitoring.

**Decision — Hold production launch.** The local build and disposable integration environment support a staging rehearsal. Payment capture, Telegram membership changes, email delivery and production recovery still need external sign-off. No deployment or real charge was made. The audit includes the pending Phase 10 implementation.

## Findings and fixes

| Priority | Observed issue | Implemented change and verification |
| --- | --- | --- |
| High | Account suspension was checked in selected privileged operations. Existing sessions still had customer policies based only on identity. | Added a verified, unbanned account check to server sessions and restrictive RLS policies to 12 private relations. Protected avatar and payment summary reads. Tested a suspended identity with unchanged claims, blocked profile changes, cross-account reads and staff-only operations. |
| High | Configured browser actions relied on framework origin handling, including requests where Origin was absent. | Require exact SITE_URL for configured browser POSTs in the proxy. Provider callbacks and the worker use their own authentication. The loopback suite checks absent and foreign origins and normal same-origin flows. |
| High | Refund verification could accept an impossible combination of processed and pending amounts. | Bound the combined reserved total by the captured amount and retain checks on provider identity, unique refund IDs, currency and payment ownership. Added a regression for an excess pending refund. |
| Medium | Telegram parsed the entire body before enforcing a character limit. A missing length header left memory use unbounded. | Both payment and Telegram endpoints enforce a streaming 256 KiB byte cap. Signature verification still uses the exact Razorpay bytes. Tested unannounced multibyte bodies, empty requests and byte preservation. |
| Medium | Storage inspection could follow redirects. Private HTTP responses and indexing directives varied by route. | Validate signed object origin and route, reject fetch redirects, retain byte count, signature and pixel checks. Apply private no-store, noindex, frame restrictions, MIME protection, referrer policy and HTTPS HSTS. Validate external media and social link formats. |
| Medium | Pending checkout reservations could survive until the next cart visit. No independent authenticated heartbeat probe existed. | Scheduled passes cancel up to 250 abandoned pending orders and prune old throttling counters. The authenticated health probe checks the database and a heartbeat younger than two minutes. In-progress provider orders are excluded. |
| Medium | Staff search expanded media and track details for every candidate. | Page through matching IDs first. Default search covers title, slug, ID, author and narrator. Use `all:` for the slower full-record search. Search remains role-gated. |
| Medium | Account help pointed at unavailable contact information despite an existing staff ticket queue. | Added customer ticket submission, own-request history and staff replies with a database limit of ten submissions per account per hour. Removed redundant footer placeholders. Tested through two browser identities. |
| Medium | No sitemap or robots route, incomplete canonical and social metadata, no story structured data. | Added a published-only, paged sitemap, robots rules, canonical URLs, share metadata, escaped CreativeWorkSeries JSON-LD, admin titles and 404 checks. Sitemap currently caps at 50,000 URLs. Split into multiple files before reaching that size. |
| Low | A single hero entrance effect loaded a motion package. Narrow admin search clipped the selected label, empty status regions left a green bar, and search offered destinations without search behavior. | Replaced the effect with reduced-motion-aware CSS, removed three packages, stacked the narrow search controls, hid empty status styling and limited search to applicable sections. Updated stale test selectors for visible controls and current preference labels. |

The [readiness migration](supabase/migrations/202612260001_readiness.sql) follows [Phase 10](supabase/migrations/202612250001_lifecycle.sql). Apply in filename order before starting the matching application. No production schema or records were altered during verification.

## What was exercised

| Journey | Evidence and boundary |
| --- | --- |
| New listener | Browser navigation, filtering, story details, audio playback, registration, local email confirmation, saved stories, profile updates, guest cart merge, a 10% coupon, pending checkout, cancellation and zero-total order. Separate SQL fixtures verify paid capture and invitation decisions. The paid Telegram path was not exercised end to end. |
| Returning listener | Browser sign-in, logout, password recovery, settings persistence, library and orders. SQL checks active renewal pricing, retained time, concurrent renewals and duplicate-capture prevention. |
| Expired listener | Database clocks, calendar months, short deadlines, lifetime, expired links, reminder deduplication, lease recovery, renewal after expiry and a 1,000-expiration burst in four batches. Mock Telegram methods exercise missing permissions, unconfirmed removal and renewal during a ban. |
| Failed payment | Local protocol and SQL tests cover payment mismatch, rejected signatures, failed and authorized observations without access, subsequent capture, refund authorization, partial and full refunds, dispute suspension and restricted restoration. No gateway credentials were used. |
| Multiple purchases | Synthetic multi-item orders, overlapping purchases, episode mapping, multiple channels, unrelated access protection, suspension and removal retries. Database updates and fake API responses do not prove channel membership. |
| Staff | Local browser tests exercise draft creation, publication, public viewing, archive, signed banner, poster and multi-audio uploads, invalid content rejection, support response and a website notification. SQL fixtures cover categories, pricing, plan edits, mappings, coupons, bundles, settings, roles, grants, extensions, revocations, job retries, templates and audit records. Some workflows were exercised at the database boundary only. |

The review followed [OWASP authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [file upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) and [REST guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html). Reviewed server actions, request parsing, fixed-origin calls, SQL parameterization and role checks, Storage access, session renewal, ownership queries, logging and private caching. Browser checks included a real customer denied access to staff, payment and automation screens. Database tests use anonymous, authenticated and service roles in an isolated PostgreSQL cluster. These checks do not constitute a formal security certification.

## Measurements

Local Chromium, production Next.js build, loopback services, no network or CPU throttling. [Measurement script](scripts/measure.mjs) opens fresh browser contexts, warms the server once, then records three samples and three featured-story interactions per visit. Values below are medians. JavaScript is encoded resource transfer for the measured visit, independent of deployment compression or caching.

| Width | JS before → after | LCP ms | INP ms | CLS | TTFB ms | Images after | Fonts after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 390 | 208 → 158 KiB | 124 → 160 | 16 → 16 | 0.000395 → 0.000395 | 19 → 26 | 614 KiB | 79 KiB |
| 1440 | 208 → 158 KiB | 116 → 132 | 24 → 24 | 0.000492 → 0.000492 | 16 → 18 | 938 KiB | 79 KiB |

The final integration rerun also measured 158 KiB of JavaScript at both widths, with LCP of 148 and 164 ms and TTFB of 28 and 24 ms respectively. The measured JS reduction was 50 KiB, about 24%. LCP and TTFB increased in these samples. The local host restarted between the runs, so timing differences cannot be attributed to a single change. Image traffic remains the largest measured component. Profile the production CDN and representative phones before selecting image quality changes. No Lighthouse or field scores are claimed. Collect [Core Web Vitals](https://web.dev/articles/vitals) at the 75th percentile after rollout.

[Database scale fixture](supabase/tests/catalog_scale.sql) added 3,000 published stories and plans in a rolled-back transaction. The recorded PostgreSQL 17 run took 8.91 ms for catalog page 250, 15.78 ms for the price-sorted page and 13.79 ms for a multi-word search. Staff search page 100 took 110.65 ms with full-record matching and 3.17 ms with scoped matching. A second run during other local checks measured 12.62, 20.26 and 17.29 ms respectively for the catalog queries and 228.03 versus 5.71 ms for staff search. These are individual local SQL timings. The database suite also races checkout, coupon reservation and payment observations. No sustained traffic or third-party webhook load test was run.

## Recovery and operating checks

A disposable PostgreSQL custom-format dump restored into a separate database with matching counts for stories (14), entitlements (1), notifications (3), Storage metadata (9) and application policies (54). No production backup was accessed. A database dump excludes the media bytes. Follow [Supabase backup guidance](https://supabase.com/docs/guides/database/backups), copy Storage separately, retain encrypted backups and rehearse restoring objects, roles, signed media access, customer reads and the matching app version. Pause workers and provider delivery during a real restore, reconcile intervening transactions and confirm deduplication before resuming. Define and sign off recovery time and data-loss objectives.

[Worker runbook](docs/lifecycle.md) covers systemd, secrets, batching, backoff and timing. Unit files passed `systemd-analyze verify`. The one-shot caller was tested against a local HTTP fixture. An authenticated GET to `/api/health` returns 204 for a fresh heartbeat, 503 for missing readiness and 401 without the worker credential. Keep the bearer in a monitor secret store. Alert independently on missing ticks, persistent failures, overdue removals and gateway discrepancies. Error logs omit raw callback payloads, credentials and message contents. Configure centralized retention, log redaction and on-call routing before launch.

## Responsive design and accessibility

[Browser matrix](tests/readiness.spec.ts) covers 11 public paths including authentication and a missing page, nine customer paths including checkout and 23 staff paths. It checks visible headings, role-specific content, navigation, browser errors and document overflow at 320, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920 and 2560 px. Additional landscape sizes are 844 × 390, 932 × 430 and 1180 × 820. All 602 combinations stayed within the one-pixel overflow tolerance. Visual spot checks included the 375 px homepage, 390 px library, 320 px notifications and 1280 px story and automation views.

The configured run uses axe at 1280 × 860 across these paths. The initial scan flagged two unnamed audio preview buttons after staff uploads. Each preview button now has a label that includes the asset name. A repeat scan reported no violations under the configured axe rule tags. Other browser tests exercise keyboard focus, mobile filters, preview playback and controls with reduced motion enabled. Document width cannot detect every clipped child, overlap or touch interaction. Complete real-device, screen-reader, zoom, dialog focus and contrast checks against [WCAG 2.2](https://www.w3.org/TR/WCAG22/) before making a conformance claim.

## Checks and reproduction

| Command | Recorded result |
| --- | --- |
| `npm audit --json` | Zero known advisories in the checked lockfile. |
| `npm run typecheck`, `npm run lint`, `npm run build` | Passed. Next.js 16.5.3 compiled the production build. |
| `npm run test:db` | Passed migration, policy, transaction, commerce, lifecycle, scale and race checks on disposable PostgreSQL. |
| `npm test -- --workers=2` | 39 passed, 10 skipped because the demo has no configured integration fixtures. |
| `npm run test:stack` | 14 passed in 1.1 minutes on the final run, including the ten fixture-dependent cases and four repeated checks. This covers 49 distinct Playwright cases across both runs. The notification test now selects the accessible combobox to avoid matching a hidden copy during rendering. |
| `npm run check:config` | Correctly returned a nonzero exit status in this checkout. HTTPS origins, Supabase keys, application and worker secrets, Telegram, live Razorpay credentials and approvals are absent. This is a launch blocker. |
| `git diff --check` | Passed. |

Use Node 22.23.3 and `npm ci`, then build before running browser tests. Verification used Chromium 147 and PostgreSQL 17.6. Set `CHROMIUM_PATH=/usr/bin/chromium` or install the Playwright browser. The SQL suite requires Bash, PostgreSQL binaries on PATH and pg_trgm.

For [the disposable integration suite](scripts/local-stack.mjs), use an isolated non-root Linux checkout with no runtime dotenv files, Docker with host networking, free loopback ports 3210 and 27451–27456, and cached images `supabase/gotrue:v2.199.0`, `supabase/storage-api:v1.37.8` and `postgrest/postgrest:v14.18`. Run `npm run test:stack`. It sets up a temporary database, synthetic accounts, a loopback gateway and SMTP capture, runs the measurement script and browser checks, then tears down the fixture. It does not require external credentials. Use `npm run test:local` only against an equivalent isolated fixture with the synthetic state and inbox paths supplied by the harness. Use `npm run measure` with a running local build for separate timing runs.

## Remaining production blockers

1. **Payments** — Test Mode API keys and webhook configuration were unavailable. Local signature, observation and transaction tests used synthetic inputs. Repeat successful and failed checkout, wrong customer and amount, retry, duplicate delivery, concurrent reconciliation and refunds in an isolated Test Mode project following [Razorpay webhook validation guidance](https://razorpay.com/docs/webhooks/validate-test/). Reconcile orders against the provider dashboard. Keep live mode disabled pending merchant approval, KYC, digital-content review and business sign-off.
2. **Telegram** — No real bot or private test channels were configured. Verify webhook registration and secret, channel IDs, invite and restrict permissions, ownership, forwarded and expired links, approval, removal, renewal and recovery with separate test accounts. [Telegram’s digital goods rules](https://core.telegram.org/bots/payments-stars) require Stars for digital goods sold inside bots and mini apps. Keep web purchases outside Telegram. Review editable bot templates for payment steering before activation. Revocation cannot recall previously copied audio.
3. **Identity, notifications and media** — Local Auth, PostgREST, file-backed Storage and captured mail worked with synthetic users. Verify hosted Supabase redirects, Google OAuth if enabled, production SMTP, Resend delivery and bounce handling, bucket policies, object backups and restore drills. Replace development content and confirm rights, privacy, terms, refund information and support contacts before accepting orders.
4. **Operations** — Set the canonical HTTPS origin and Supabase URL before building so HSTS and remote image rules reflect the target environment. Restrict proxy access, overwrite untrusted forwarding headers and configure edge rate limits. Provision distinct secrets outside the repository. Validate TLS, access controls, authenticated scheduling, monitoring, alerts and recovery on the actual infrastructure. Test provider downtime, maintenance recovery and representative sustained load before public launch.

**Release decision remains on hold.** Record external test evidence and operational sign-off before deploying. No real charge, production data change, deployment or real Telegram membership action was performed.
