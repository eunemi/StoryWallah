# StoryWallah media storage

## Setup

1. Use a Supabase project with Auth, Storage and the Data API enabled. Apply the [backend migrations](backend.md#installation-and-upgrades) in order. The [media migration](../supabase/migrations/202612210001_media.sql) requires the Storage schema and permission to create policies on `storage.objects`. It creates two new private buckets. Check for conflicting bucket names before upgrading.
2. Set the server environment as described in [Enable Supabase](../README.md#enable-supabase). Supply `SUPABASE_SERVICE_ROLE_KEY` as a server-only secret or legacy service-role JWT. Never use a public environment prefix. Restart the app. Run with Node 22. WebP thumbnailing uses Sharp on the server. A database alone cannot serve uploaded files.
3. Provision the [owner](admin.md#first-owner) and sign in. In **Media → Storage overview**, an owner or administrator can set maximum sizes in MiB. Keep these within the project's global Storage upload cap. A lower infrastructure limit still applies.
4. Check your deployment's allowed origins and network policies. Browsers need direct access to the project's Storage service, including PUT, POST, PATCH, HEAD, range requests, TUS headers, x-signature and Location. Self-hosted gateways must return externally reachable TUS locations including the storage route prefix. Use HTTPS in production.
5. Test with a small image and a free audio file before publishing. Check the actual deployment's image optimizer, storage permissions, avatar privacy, upload retry and mobile codecs.

| Use | Bucket | Default | Application maximum |
| --- | --- | --- | --- |
| Posters, banners, categories, promotions, thumbnails, logos and favicons | sw-media | 10 MiB | 15 MiB and 40 million decoded pixels |
| Free audio | sw-media | 30 MiB | 50 MiB |
| Video trailers | sw-media | 50 MiB | 50 MiB |
| Private customer avatar | sw-avatars | 2 MiB stored | 5 MiB source, converted to square WebP up to 512 px |

## Publishing

- Upload from **Admin → Media** or expand the upload panel in the story editor. Select the asset type before choosing files. Each queue accepts up to 12 files. Uploads run sequentially. The original image stays intact when Original is selected. Choosing a ratio exports a new WebP crop up to 4096 px using the selected focal point. The browser sends only the cropped version. Keep source masters separately.
- Images accept JPEG, PNG, WebP and AVIF. Start with 2:3 for posters, 21:9 for cinematic artwork, 16:9 for trailers, square for categories and 3:1 for promotions. Check each layout before publishing. Add meaningful alt text for covers.
- Use the editor's linked-record search to reuse files. A story can use several MP3, M4A, WAV or Ogg tracks. Edit the title, description, episode, duration, order and publication flag for each track. Duration comes from browser metadata and can be corrected. The free-episode checkbox describes the file. **The player exposes the entire uploaded file.** Prepare short promotional clips offline. Never submit paid episodes or source recordings containing paid content. Premium delivery stays on Telegram.
- Use an authorized MP4 or WebM, or one exact external URL. Accepted forms are `https://www.youtube.com/watch?v=VIDEO_ID`, `https://youtu.be/VIDEO_ID` and `https://vimeo.com/NUMERIC_ID`. Remove tracking parameters. Pick story, home, both or hidden. Home placement applies to titles present in the homepage catalog. The player loads an embed or mounts the video after a click. Codec support depends on the device. MP4 with H.264 and AAC is a practical compatibility choice.
- Save a draft, reopen it and choose **Preview saved story page** to inspect saved content and enabled pricing. Publishing grants access through current visible references. A shared file remains public while any published reference exists. Moving a published story to draft removes it from the public catalog. Use Duplicate to stage a separate revision.
- **Replace file across all uses** creates a separate upload, then swaps references transactionally on confirmation. Changing only one story uses the story editor instead. The database protects files referenced by stories, categories and website settings, including drafts. Bulk operations process records independently. Legacy public paths remain publicly accessible outside these protections. Removing their registration does not remove the original public file.
- Customers can upload or remove their own photo in Settings. The chosen preset is the fallback. Staff library permissions do not grant access to another customer's avatar.

## Transfer and lifecycle

The server verifies the account and authorizes a reservation. The database locks the account and limits reservations to 100 per hour for media staff and eight per hour for other accounts. Failed and cancelled transfers count. The bucket policy denies direct browser operations, including under other permissive policies. Only the server issues scoped upload tokens for generated paths. Staff never receive the service key.

Small files use signed PUT. Files over 6 MiB use the [Supabase signed resumable upload protocol](https://supabase.com/docs/guides/storage/uploads/resumable-uploads) with 6 MiB chunks and automatic in-session retries. Closing the dialog cancels active transfers. A manual retry starts a fresh reservation. Reloading does not retain local files or tokens.

After transfer the server checks the MIME type, size and signature. It reads up to 64 KiB of audio or video and decodes images to produce 360 px library thumbnails. Finalization requires a fresh, matching reservation. This is format validation, not a content-rights check, malware scanner or full codec decoder. There is no transcoding service. Rejecting unsupported content leaves a private object eligible for cleanup.

Published images stream through a same-origin route for responsive Next image optimization. Public audio and video redirect to five-minute signed URLs. Staff preview and avatar links expire after 90 seconds. Revoking a reference stops new authorizations. Previously signed links, browser copies and optimized image caches can outlive that change. Unpublished material should never be placed in the legacy public catalog bucket.

**Clean expired uploads** removes up to 40 rejected, abandoned or deleted objects per run after the 26-hour reservation grace period. It uses the Storage API, then clears database records. An interrupted cleanup can be retried after 15 minutes. Repeat until caught up. Verified unused assets remain available for reuse until manually deleted. No background scheduler is installed.

Storage overview counts verified editorial originals and their recorded sizes. It excludes avatars, thumbnails, pending transfers, deleted items awaiting cleanup and legacy paths. Use the provider dashboard for billed capacity and egress. Budget for storage, read requests, image processing, playback traffic and the application's image cache.

## Verification

`npm run test:db` creates a disposable PostgreSQL cluster with minimal Auth and Storage tables. [Media SQL tests](../supabase/tests/media.sql) check access, limits, publication, preview visibility, replacement and protected deletion. They do not exercise object transfer.

`npm run build` followed by `npm test` covers public transport, mini-player navigation, unauthorized reads, formats and URL validation. For the optional real transfer test use a disposable local seeded Supabase instance, a verified media staff session at http://127.0.0.1:3210 and a Playwright storage-state JSON file outside the repository. Set `SW_MEDIA_STATE` to that file's absolute path and run `npm test -- tests/media.spec.ts`. The test leaves sample uploads in the disposable project. Delete the session file afterwards.
