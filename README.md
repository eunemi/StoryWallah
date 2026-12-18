# StoryWallah

Phase 02 is a responsive audio storytelling storefront built with Next.js App Router, React, strict TypeScript, Tailwind CSS, Framer Motion and Lucide. The homepage and published story pages are prerendered with development data. The catalog is rendered on the server for each query. No account, credentials or external services are required.

## What’s available

- [Home](http://localhost:3000/) features four stories, genre shortcuts, collections, bookmarks and sample offers.
- [Explore Stories](http://localhost:3000/stories) supports title, genre and language search, price bounds, story status, sorting, result counts, empty states and a mobile filter drawer. Eight results are returned per page.
- [God King Emperor](http://localhost:3000/stories/god-king-emperor) demonstrates a 1,600-episode title, a ₹130 monthly offer, two English previews, time-based access plans and related stories. Each of the 13 published stories has its own URL, metadata, FAQs and plan selection. Unknown slugs return HTTP 404.
- The desktop summary and mobile purchase bar update as plans change. Buy access opens a development notice showing the selection. No order or entitlement is created.
- Preview controls include play, pause, seek, replay, volume, mute, speed, track selection and transcripts. Only configured local sample files are served. Unconfigured tracks show an unavailable state and failed loads can be retried.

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

Search and price edits are debounced by 180 ms. Edits reset pagination. The server indexes published fixtures, prepares sort orders once, then filters and slices by page. The client receives only the current result page. Popularity and recency use editorial fixture order. Related titles match genre, then category, then the featured collection, excluding duplicates and the current title.

The fixture repository scans the in-memory index per query. A production adapter should push text search, price bounds, ordering, counts and pagination into indexed database queries. The fixture build enumerates all published slugs. Rebuild after adding titles or changing visibility. Plan IDs and story IDs identify future checkout selections. Always look up plan availability and pricing again on the server.

## Local setup

Use Node.js 20.19.5 or newer and npm. The project includes an npm lockfile for reproducible installs.

```sh
npm ci
npm run dev
```

Set the optional server environment variable `SITE_URL` to the public origin before building for deployment. Canonical and Open Graph URLs default to `http://localhost:3000`.

Visit [localhost:3000](http://localhost:3000). To run an optimized build, stop the development server and run the following commands.

```sh
npm run build
npm start
```

## Development checks

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Generate route types and run TypeScript without emitting JS |
| `npm run lint` | Run ESLint, including Next.js and accessibility rules |
| `npm run format` | Reformat source, configuration and tests with Prettier |
| `npm run build` | Compile, typecheck and prerender the app |
| `npm test` | Exercise the production build in Chromium using Playwright |

Build before testing. Install Chromium once with `npx playwright install chromium` or use an existing installation with `CHROMIUM_PATH=/usr/bin/chromium npm test`. Tests start the app on port 3210 and can reuse an existing local production server. Restart that server after changing the build.

The suite covers viewport widths 320, 375, 390, 768, 1024, 1440 and 1920 px. It checks hero changes, overflow, navigation, all story routes, unknown slugs, filters, URL restoration, pagination, sorting, live price updates, offer details, local bookmarks, keyboard focus, audio metadata, playback, failed audio recovery and axe scans. Automated checks still need to be supplemented with real-device and assistive technology testing before release.

## Project map

| Location | Responsibility |
| --- | --- |
| `src/app/` | Routes, shared layout, metadata, loading skeletons, error boundary and 404 |
| `src/styles/` | Tailwind theme tokens, shared controls, hero, collections, dialogs and responsive layouts |
| `src/domain/catalog.ts` | Public catalog types, genres, INR formatting, plan pricing, discount calculation and query serialization |
| `src/data/catalog.ts` | Server entry point and local sample stories, collections, plans and offers |
| `src/data/search.ts` | Server-side filtering, sort orders, pagination and related titles |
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

All 13 stories, languages, counts, offers, plan durations and prices are fixtures. The story language can be Hindi or English. All 14 synthetic preview tracks are in English. No author or full-series narrator is attributed without a source. The sample catalog includes God King Emperor with 1,600 episodes and an example ₹130 plan. The fixture helper takes whole rupees and converts them to integer paise for the domain model. Each plan carries its own duration in days. No timer starts when a plan is selected.

The artwork comes from the built-in image generation tool. See [the prompts](docs/artwork.md). Portrait covers are about 4:5. Wide featured illustrations position the main subject near 70% of the width so that the phone crop preserves the face. The original English excerpts use synthetic narration rendered locally with Piper and the [LJ Speech medium voice](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/medium). The MP3 files and transcripts are included, so no speech engine is needed at runtime. DM Sans and Cinzel are served locally through Fontsource.

My Library saves story IDs under `storywallah:saved:v1` in browser storage. Clearing site data removes bookmarks. When storage is unavailable, bookmarks last for the current page session. No customer data is requested. Sign-in, support, social channels and policies open explanatory dialogs until actual services and approved information are supplied.

## Integration boundaries for later phases

- Replace `getCatalog()` with a server-side Supabase repository. Keep published stories, artwork and preview references, ordered collections, plans, offer items and durations editable through an authenticated admin dashboard. Revalidate the prerendered catalog after publishing. Keep unpublished content and channel mappings out of the public response.
- Use separate storage and upload validation for covers, banners and previews. Premium episodes stay on Telegram. Restrict admin operations through server authorization and database access policies.
- Create Razorpay orders server-side using authoritative plan and offer records. Store a price and duration snapshot per order. Verify payment notifications and record each payment once before granting access.
- Keep verified entitlements separate from local bookmarks. Map each entitlement to the customer, story and private channel with start and expiration timestamps. Queue Telegram invites and revocations with retries. Check for renewed or overlapping access before removal.
- Keep payment secrets, database service credentials and Telegram tokens server-only. Add real authentication, deployment configuration, approved policy pages and verified support and social destinations before launch.

No checkout, payment confirmation, premium audio delivery, authentication, admin service, database or Telegram automation runs in Phase 02.
