# StoryWallah launch checklist

**Hold commercial launch** until the owner records evidence for every remaining gate. Keep staging data and production credentials separate.

## Delivered

- [x] Protected Vercel staging build and Supabase staging project in Mumbai.
- [x] Twelve application migrations, private buckets, RLS inspection and synthetic catalog.
- [x] Operator-only owner setup and eight editable business pages implemented.
- [x] Database-only Cron sweep observed. No outbound delivery enabled.
- [x] Local authorization, payment fixtures, mock Telegram tests and database restore.
- [x] Deployed layout and access checks on four Chromium viewport sizes.

## Owner and operator actions

- [ ] [Connect the private staging key](ENVIRONMENT_SETUP.md), set stable Auth callbacks, SMTP and optional Google. Remove temporary sharing access. Verify redirects, local and third-party login, password recovery and account suspension.
- [ ] Confirm a verified owner UUID and email and run the [one-time bootstrap](ADMIN_USER_GUIDE.md). Check role changes, audit entries and restricted staff.
- [ ] Verify content rights and approve terms, privacy, refund and cancellation conditions, support details, access restrictions, duration and renewal, Telegram and distribution pages. Remove all synthetic content from the commercial environment.
- [ ] Complete [Razorpay onboarding](PAYMENT_SETUP.md) and [Telegram review](TELEGRAM_SETUP.md). Record merchant and platform approval. No checkout links inside Telegram.
- [ ] Install and monitor the full authenticated dispatcher. Verify provider endpoint reachability, a missing heartbeat alarm, queue retries, protected health status, payment discrepancies and failed removals.
- [ ] Authorize budget and commercial plan. Configure a separate production database, encrypted backup copies, restore objectives, incident contact, DNS, HTTPS and rollback. Review database advisories, logs and edge limits.

## Required rehearsal

Use Test Mode, two Telegram identities and dedicated private test channels. Save the deployment SHA, timestamps, redacted order references, expected outcome and actual outcome.

1. In Admin create a draft, upload artwork and two audio previews, configure a price and a short plan, map the correct verified private channel, publish and confirm public discovery.
2. Register and verify a customer, link Telegram in the same browser, select the plan and complete a Test Mode payment. Verify the backend captured the expected amount and issued exactly one personal invitation. A second identity must be denied even with a forwarded link.
3. Join as the correct user, check activation and expiry in My Library and verify the purchase history. Let the entitlement expire. Confirm database expiration and actual channel removal. Reject the expired invite, renew through Test Mode, rejoin and verify restored access.
4. Repeat for a failed payment, duplicate callback, duplicate webhook, alternate currency, full and partial refund, concurrent renewal during removal, overlapping purchases and unrelated channels. Stop and restart the scheduler in staging. Check recovery and no duplicate charges, access or unapproved removal.
5. Repeat critical flows on real phones, tablets, laptops and desktops, including assistive technology, slow networks, audio playback, Google sign-in if enabled and supported checkout methods. Test Support and a failed notification retry.

- [ ] All rehearsal evidence reviewed, approval flags authorized and commercial preflight passed.
- [ ] Owner authorizes production promotion and any live transaction separately.
