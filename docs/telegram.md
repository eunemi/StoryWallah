# StoryWallah Telegram delivery

## Set up a private test deployment

1. Open the verified [BotFather](https://t.me/BotFather), send `/newbot`, choose a display name and an available username ending in `bot`. Save the token in your deployment secret manager. Configure the bot picture, description and support details. Leave group privacy enabled. Use separate bots, channels and Supabase projects for development and production.
2. Follow the [Supabase setup](../README.md#enable-supabase) and apply every migration through [202612240001_telegram.sql](../supabase/migrations/202612240001_telegram.sql). Keep sw_private out of PostgREST's exposed schemas. Never deploy test fixtures from supabase/tests.
3. Set the following variables on the server. Keep the existing Supabase service key, publishable key and AUTH_SECRET configured. Generate each additional secret separately with `openssl rand -hex 32`. The bot username excludes @. The optional support handle includes @.

```dotenv
SITE_URL=https://staging.example.com
TELEGRAM_BOT_TOKEN=
TELEGRAM_BOT_USERNAME=StoryWallahExampleBot
TELEGRAM_WEBHOOK_SECRET=
TELEGRAM_WORKER_SECRET=
TELEGRAM_SUPPORT=@ExampleSupport
```

4. For development, run the site locally and expose it through a trusted HTTPS tunnel. Set SITE_URL to the exact public origin without a trailing slash, configure Auth redirects and open the site at that origin. Keep request bodies, URLs with tokens, headers, deep links and bot responses out of proxy logs. Block oversized bodies and rate-limit requests at the edge.
5. Run `npm run telegram:setup` with Node 22.13+ and the same environment as the server. This checks the username using getMe, registers the six private commands, sets the HTTPS webhook at `/api/webhooks/telegram` and checks its URL. Run it again after changing the origin or webhook secret. Forward the X-Telegram-Bot-Api-Secret-Token header unchanged. Telegram sends message, callback_query, chat_join_request, chat_member and my_chat_member updates. Avoid running getUpdates while the webhook is registered.
6. Run `npm run telegram:worker` as a supervised process. It only needs SITE_URL and TELEGRAM_WORKER_SECRET. Alternatively schedule an HTTPS POST to `/api/telegram/worker` with the Authorization header set to Bearer followed by that secret every minute or more frequently. Each request drains up to 12 jobs. Payment, account and channel actions also request a short follow-up run. The periodic worker is essential for expiry, removals and recovering interrupted work. Monitor failures, scheduler uptime and queue age. Physical removal can lag behind database expiry by the polling interval, backlog and Telegram outages.

## Configure the channels

Create dedicated **private broadcast channels** for each episode block. Add the bot as an administrator with invitation and member restriction rights. Remove unrelated invite links and avoid other auto-approval bots or manual approvals. The bot can remove unauthorized members. Never use a general community channel. Confirm the real posts in each channel match the planned episodes before enabling sales. Telegram membership applies to the whole channel. The API cannot isolate individual posts or verify that an audio file contains the advertised episode.

In Admin → Telegram channels, save the story, numeric negative chat ID and inclusive episode range. Obtain the ID from a trusted admin integration or a private channel update, keeping it off the storefront. Reopen the record, choose **Verify and enable**, then use the Plans channel picker to attach the records. Verification checks the bot identity, channel type, private visibility and the administrator rights returned by getChatMember. Channel identity and range stay fixed. Replace a channel with a new record if the content boundary changes. Disabling a channel deactivates mapped plans. Verify it and review affected plans before republishing.

| Private channel | Episodes | Full plan | First 500 |
| --- | --- | --- | --- |
| A | 1–500 | Included | Included |
| B | 501–1000 | Included | Excluded |
| C | 1001–1600 | Included | Excluded |

Save drafts inactive until the verified channels cover the entire plan. A paid bundle or membership inherits the included plans' mappings. Checkout saves the channel set per purchased item. Future catalog edits do not expand a purchase. Review existing plans and legacy purchases for missing mappings before launch. Old purchases without a complete snapshot need operator review. The worker never guesses channels by story. Legacy library entries and manual gifts alone do not authorize channel membership.

## Linking and delivery

Customers start at **Account → Telegram**, open the bot, tap Start and match the numeric ID with the website in the same browser. Reject unexpected requests. The [deep link](https://core.telegram.org/bots/features#deep-linking) contains 32 random bytes encoded in base64url. The database retains only its digest and a separate browser binding digest. The bot consumes the token once. Website confirmation must occur within ten minutes. Disconnect blocks new linking until the worker removes old access. Fix lost bot permissions before retrying blocked removals.

The bot responds to /start, /mystories, /access, /expiry, /help and /support in private chats. It uses the sender ID for all lookups. It provides access information and support. Digital goods sold in Telegram bots or Mini Apps require [Telegram Stars](https://core.telegram.org/bots/payments-stars). Keep website payments independent. Do not redirect customers to external payment methods through the bot.

After verified capture or authorized free fulfillment, the service resumes eligible grants for linked users. An unlinked purchase stays saved until confirmation. Immediate plans run from capture. First-join plans activate on confirmed membership within the activation window. Invitations use [join requests](https://core.telegram.org/bots/api#createchatinvitelink), last at most 15 minutes and are bound by digest, channel, Telegram ID and entitlement. The customer can generate fresh links in Telegram settings. The service checks authorization before [approving a request](https://core.telegram.org/bots/api#approvechatjoinrequest), confirms membership with Telegram and attempts to revoke the used link. Database invalidation also prevents replay. Expiry and refunds recheck overlapping access before removal. A future eligible purchase can unban the verified user.

## Monitoring and verification

- Inspect Admin → Telegram channels, Members, Fulfillment jobs and Activity. A blocked bot, missing permission or API outage can delay delivery. Restore access, reverify the channel or unblock the bot. Retryable delivery failures use backoff and Telegram retry_after. Abandoned leases become eligible again. Message delivery is at least once. Duplicate notifications are possible after a crash.
- Webhook 401 indicates a secret mismatch. A 503 requests redelivery. Check registration and server availability. Never paste the bot token into a support ticket. Rotate it through BotFather if exposed.
- Run `npm run test:db` to check publication, ownership, single-use links, episode boundaries, activation, expired access, overlapping access, disconnect and replay in disposable PostgreSQL. Run `npm run build` and `npm test` for the web suite.
- Before launch, use two real test Telegram identities. Verify a paid Test Mode order before linking, link and confirm the intended account, forward its invitation to the second identity and verify rejection. Test all three channel boundaries, membership leave and rejoin, expiry, a renewal, suspension, full refund and account switching. Check permission loss, worker restarts and Telegram rate limits. Never mix a test bot or synthetic purchases with production channels.
