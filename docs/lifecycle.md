# Access lifecycle and operations

## Install the scheduler

Apply every migration through [202612260001_readiness.sql](../supabase/migrations/202612260001_readiness.sql) on staging first. Deploy the matching server and stop any old polling process. Keep `sw_private` outside PostgREST. The server needs the [Supabase settings](../README.md#enable-supabase), including the service role key, plus a separate random `TELEGRAM_WORKER_SECRET` of at least 32 characters. Generate it with `openssl rand -hex 32`. Use HTTPS. Never put the bearer in a URL or access log.

A [systemd calendar timer](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html) runs the same short POST on a Linux host twice a minute. It works with a remotely hosted Next.js application. This keeps the timer outside Next.js and avoids storing an HTTP secret in the database. One timer is enough initially. Persistent scheduling catches up after a host restart. PostgreSQL retains outstanding work across restarts. No process sleeps between requests.

1. Install Node 22 at `/usr/bin/node` on the scheduler host or adjust the service path. Place [telegram-worker.mjs](../scripts/telegram-worker.mjs) at `/opt/storywallah/scripts/telegram-worker.mjs`. The service uses a dynamic account and needs read access to that script.
2. Create a root-owned mode 0600 file at `/etc/storywallah-worker.env` with just `SITE_URL=https://your-deployment.example` and `TELEGRAM_WORKER_SECRET=<same random secret>` on separate lines. Use the exact origin without a trailing slash. Keep database, bot, email and payment keys on the app server.
3. From the project root on that host, install the [timer](../deploy/storywallah.timer) and [service](../deploy/storywallah.service).

```sh
sudo install -D -m 0644 scripts/telegram-worker.mjs /opt/storywallah/scripts/telegram-worker.mjs
sudo install -m 0644 deploy/storywallah.timer deploy/storywallah.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now storywallah.timer
sudo systemctl start storywallah.service
systemctl list-timers storywallah.timer
sudo journalctl -u storywallah.service -n 20
```

4. Check **Admin → Automation** for a fresh successful run. Alert on service failure in your host monitor and on no successful run for two minutes. Use an independent uptime monitor for a stopped host. A scheduler cannot report its own outage while it is offline.

For local checks, `npm run telegram:worker` now runs once. A managed scheduler can also POST without a body to `/api/telegram/worker` with `Authorization: Bearer <secret>`. Block redirects, limit ingress to the runner where possible and allow 60 seconds of server execution. Use the supplied cadence for the dashboard's next-run estimate. A 401 indicates a wrong bearer. A 503 indicates missing configuration or a failed pass. An individual job may still be retrying after a successful pass. Expiration and website dispatch can run without a bot.

## Timing and renewal

Postgres evaluates UTC start-inclusive and end-exclusive intervals. Order items freeze the story, range, activation rule, duration, price, discount context and channel mappings. Hours and days are UTC intervals. Months use calendar arithmetic. Custom lengths use the plan's unit and count. Lifetime purchases have no automatic end. Each item in a bundle or membership expires independently. First-join plans use verified membership and any activation deadline. Free checkout keeps the existing verified-delivery requirement.

Open **My Library → Renew access** on an active or expired purchase. The cart offers compatible published plans covering the original range or a wider one. Review the duration, range, renewal price, eligible coupon, discount and total before accepting. Checkout reprices server-side. There is no recurring charge. A verified capture or eligible zero-total checkout uses the original activation conditions. Activation locks the customer and story, appends to the latest paid period still active or scheduled and starts at activation if all prior periods ended. An upgraded range starts with that new period. A scheduled renewal appears under All. Replayed captures cannot add another period for the same item.

A sweep marks due access expired, invalidates outstanding invitation digests and schedules channel checks in the same transaction. Expiration and scheduled revocation block authorization even during downtime. Before a ban the worker checks all purchases for the same verified Telegram identity and channel, including eligible first-join purchases. A disabled channel stops fresh invitations while valid paid coverage still protects against removal. It requests [banChatMember](https://core.telegram.org/bots/api#banchatmember) and confirms absence via [getChatMember](https://core.telegram.org/bots/api#getchatmember). Failure stays pending or failed until a check succeeds. A renewal racing an in-flight request may still briefly interrupt membership. A post-operation check queues repair. The grant path checks eligibility before [unbanning](https://core.telegram.org/bots/api#unbanchatmember) and issuing another short-lived join-request link. A customer may need to request entry again. Telegram and PostgreSQL cannot commit atomically.

Use [dedicated private channels](telegram.md) and give the bot both invite and restrict-member permissions. Remove unrelated invite links and alternative approval paths. No full channel enumeration is attempted. **Removing access cannot delete audio already copied, downloaded or recorded by customers.**

## Payment recovery and disputes

Keep the [checkout and webhook settings](../README.md#razorpay-website-checkout). Also subscribe to [Razorpay dispute webhooks](https://razorpay.com/docs/webhooks/disputes/) for `payment.dispute.created`, `payment.dispute.action_required`, `payment.dispute.under_review`, `payment.dispute.lost`, `payment.dispute.won` and `payment.dispute.closed`. The server verifies the raw signature, event identity, provider receipt, payment and current dispute record. Monitor rejected events and request redelivery after outages.

A processed full refund or lost dispute revokes only that order's entitlements. Partial refunds retain access under the current policy. Open disputes suspend the relevant entitlements. A won or closed dispute leaves any suspended access awaiting explicit review. Restore requires an eligible order, resolved dispute and unsuspended account. Separate purchases continue to count. A customer suspension triggers a membership check and invalidates outstanding invitations. After account restoration only still-eligible purchases resume.

The scheduler checks orders starting two minutes after gateway initiation. It checks processing payments every five minutes for the first day, then daily. Paid and partially refunded transactions are checked daily. Errors return after 15 minutes. A check uses the same provider verification as the signed webhook. In **Payments** compare mode, receipt, amount and currency before manual reconciliation. Never synthesize a capture, reopen a refunded order or replay a refund request to repair access.

## Notifications

Owners and administrators can use **Admin → Notifications** to edit and enable templates, choose channels, preview sample values, save changes and send a test to their own account. Custom IDs start with `custom_`. Text is plain and variables are replaced once. Only listed fields can be interpolated. Missing values show as a dash. Include `{story}` and `{expiry}` in reminders. Use `{message}` for broadcast content. Confirm before sending to opted-in verified users. Avoid links to outside payment methods or directions to buy digital goods through external checkout in bot messages. See [Telegram's digital goods rules](https://core.telegram.org/bots/payments-stars).

Default early reminders run at 168, 72 and 24 hours. Expiration has a separate template. Windows before activation are excluded. Missed windows collapse to the nearest applicable reminder. Changed deadlines and renewals invalidate old reminders. Customers choose reminders and announcements in Settings. Transaction and access notices are independent. **Account → Notifications** stores delivered website messages and per-user read state.

Telegram needs a confirmed linked account. For email, configure `RESEND_API_KEY` and `NOTIFICATION_FROM` using a verified sender on the server. Unavailable recipients or unconfigured email are skipped. Each event and medium has a unique job. Delivery history shows timestamps, attempts, failures and retries without logging message contents or recipient addresses. The email job ID is a [Resend idempotency key](https://resend.com/docs/dashboard/emails/idempotency-keys) with a 24-hour provider window. Delivery means provider acceptance. A crash between external acceptance and database acknowledgment can still duplicate a Telegram message or a late email retry.

## Capacity and recovery

- With a healthy idle worker, allow up to 30 seconds to the next tick, one second of timer accuracy and API latency. Target **under 60 seconds** for a single normal channel removal. This is an operating target. Backlog, rate limits, provider outages or missing permissions have no finite worst-case delay. Check queue age and size before promising a deadline.
- At this cadence expect 2,880 scheduled requests per day or 86,400 per 30-day month. Budget for a small existing Linux host, app execution and database traffic, stored history, provider lookups and optional email. Check actual host and provider quotas. An idle pass still performs database calls. Keep payment polling capacity above the daily check volume.
- A sweep handles up to 250 rows per expiration category, reminder window, inspection pass and announcement batch. Four passes can transition 1,000 simultaneous due expirations. External delivery is separate. `AUTOMATION_CONCURRENCY` defaults to 2 and accepts 1–8 per pool. A pass starts at most 24 membership and 48 notification jobs per lane plus eight gateway checks, subject to a 12-second admission budget. A running multi-channel job checkpoints progress and yields. Scale gradually with measured latency and [Telegram limits](https://core.telegram.org/bots/faq#my-bot-is-hitting-limits-how-do-i-avoid-this).
- Claims use [row locks and SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE). Fulfillment and notice leases recover after three minutes. Disconnect leases expire after 90 seconds. Failures back off exponentially up to an hour, respecting Telegram retry instructions. Queued future checks are included in pending counts. Check the UTC deadline before intervening.
- **Admin → Automation** shows heartbeat, queue totals, expiring plans, failed jobs and recent mismatches. Owners and administrators receive website failure alerts grouped by class and UTC hour. Fix missing rights in Telegram, verify the channel again and retry failed jobs. Reconcile runs a bounded sweep and advances failed payment checks and disconnects. Linked active plans are inspected roughly every 12 hours subject to queue capacity. A missing finite end is rebuilt from its snapshot. Review other discrepancies manually against the original order. Review database growth and retain payment and audit records according to your retention policy.
- **Customer access** shows history and accepts a reason for changes. Extend uses days. Deadline sets an absolute end. Schedule sets a future revocation. Revoke withdraws authorization immediately. Restore requires a future expiry. Verify queues a fresh check. New complimentary grants with verified coverage get a zero-price order and frozen channels. Legacy or unmapped gifts remain library-only. Verify coverage before granting channel access.

## Staging checklist

Run `npm run test:db`, `npm run typecheck`, `npm run lint`, `npm run build` and `npm test`. The database suite uses isolated accounts and synthetic channels. Browser tests requiring local Auth, SMTP capture, disposable checkout fixtures or Storage need their own configured test project.

Before launch use an isolated Supabase instance, Razorpay Test Mode, a separate bot, two dedicated Telegram identities and private test channels. Confirm an active renewal, expired renewal, bundle overlap, short admin deadline, partial and full refunds, dispute handling and a failed removal after removing restrict permissions. Check stale links from the second identity. Restore permissions, retry, renew during removal, restart the timer after downtime and verify access, notification history, owner alerts and the actual channel member state. Send email only to a test mailbox. Local tests cannot certify these provider interactions.
