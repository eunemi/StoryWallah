# StoryWallah launch guide

## Which link should I use?

| Purpose | Address | What to expect |
| --- | --- | --- |
| Browse on a phone or computer | [Public preview](https://storywallah-preview.vercel.app) | Anyone can browse sample stories, search and play audio previews. Sign-in, purchases and delivery are disabled. |
| Test accounts and Admin | [Protected staging](https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app) | Sign in with a Vercel team account. The staging server key, email callbacks and first owner are configured. |
| Serve customers | `https://storywallah.vercel.app` | Reserved for production. The first deployment was canceled and the address returned 404 at the last check. |

The public preview points to [this read-only deployment](https://vercel.com/arya-s-projects-fb726185/storywallah/9P9azTALzD6T1te7QkiwNS2xcb3j). Only `storywallah-preview.vercel.app` has a [Vercel protection exception](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/deployment-protection-exceptions). The exception stays with that address when it moves to another build. Remove the exception before assigning the address to any private build. Anyone can see stories published in the staging database, so keep staging data suitable for public viewing.

## Staging setup

### 1. Staging server key — completed

The existing staging deployment has a working key. Skip this step unless rotating it.

Open [Supabase API Keys](https://supabase.com/dashboard/project/ifwivxaeraxwcvaisodk/settings/api-keys). Confirm the project is `storywallah-staging` and create a new secret key. In [Vercel Environment Variables](https://vercel.com/arya-s-projects-fb726185/storywallah/settings/environment-variables), save it with these settings.

| Field | Value |
| --- | --- |
| Name | `SUPABASE_SERVICE_ROLE_KEY` |
| Value | Paste the new key beginning with `sb_secret_` directly into Vercel. |
| Environment | Preview only. Leave Production and Development unchecked. |
| Git source | Reviewed commit from `main`. [Verify Preview settings](ENVIRONMENT_SETUP.md#connect-the-staging-app) before redeploying. |
| Sensitive | On |

Keep the key out of chat, Git and screenshots.

### 2. Configure Supabase Auth

Open [URL Configuration](https://supabase.com/dashboard/project/ifwivxaeraxwcvaisodk/auth/url-configuration). Vercel already has the matching `SITE_URL` for this branch.

**Site URL**

```text
https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app
```

**Redirect URLs** — add each line as a separate entry.

```text
https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app/auth/callback
https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app/auth/callback?**
```

Save the changes. Open confirmation links in the same browser you used to sign up on protected staging.

### What happens next

The protected branch has been redeployed with `ALLOW_READ_ONLY_PREVIEW=false`. Login and registration forms are enabled. The guest cart and library API passed checks. The first owner confirmed their email and signed in. Check recovery and uploads separately. Keep the public catalog on the read-only build.

The [one-time owner setup](ADMIN_USER_GUIDE.md#first-owner) is complete on staging. For [Google sign-in](ENVIRONMENT_SETUP.md#google-sign-in-on-staging), select the existing owner's verified email and check Admin access. Never create another owner to link a login method.

## Before opening to customers

| Prepare | Verify |
| --- | --- |
| A separate empty [Supabase](https://supabase.com/dashboard) project named `storywallah-production`, preferably in Mumbai. Review any cost before proceeding. | Check all 12 migrations, row-level security, private storage, backups and a restore. Avoid rerunning migrations on staging or loading demo data in production. |
| A [Vercel plan](https://vercel.com/arya-s-projects-fb726185/storywallah) eligible for commercial use. Review the [Hobby plan terms](https://vercel.com/legal/terms). | Use the production Supabase URL and its own publishable and secret keys. Set `SITE_URL=https://storywallah.vercel.app` and use that origin with the same callback paths in production Auth. A custom website domain is optional. |
| A verified sender, SMTP host, port and credentials for [Supabase Auth email](https://supabase.com/docs/guides/auth/auth-smtp). | Test signup and password reset with an external email address. Default SMTP is restricted to team addresses. Resend for app notifications and Google sign-in are separate options. |
| Merchant verification, settlement account, product eligibility, Test Mode keys and a webhook secret in the [Razorpay Dashboard](https://dashboard.razorpay.com/). | Follow the [payment guide](PAYMENT_SETUP.md) to test capture, failed payments, duplicate events and refunds in staging. Keep live credentials separate. |
| A dedicated [test bot](https://t.me/BotFather), two test users and two private channels. Grant the bot permission to invite, approve, restrict and remove members. | Follow the [Telegram guide](TELEGRAM_SETUP.md) to verify linking, joining, refusal of a forwarded invite, expiry removal and re-entry after renewal. Review [Telegram Stars requirements](https://core.telegram.org/bots/payments-stars) and confirm eligibility for website checkout with channel delivery. |
| Business identity, support email, story rights, artwork, audio, pricing and access durations. | Review and publish the eight [business pages](ADMIN_USER_GUIDE.md) in Admin. Map every plan to its verified channel and episode range. |

## Deployment operator checklist

- Use the [environment reference](ENVIRONMENT_SETUP.md). Generate separate production values for `AUTH_SECRET`, `HEALTH_CHECK_SECRET` and `TELEGRAM_WORKER_SECRET`. Start with `ALLOW_DEMO_CATALOG=false`, `ALLOW_READ_ONLY_PREVIEW=false` and `RAZORPAY_MODE=disabled`. Keep test keys out of production.
- Provide a stable HTTPS staging endpoint that accepts provider requests without a Vercel login redirect. Both existing preview addresses are unsuitable for webhooks. Test [Razorpay](https://razorpay.com/docs/webhooks/validate-test/) at `/api/webhooks/razorpay` and [Telegram](https://core.telegram.org/bots/api#setwebhook) at `/api/webhooks/telegram`. Use these paths on the production origin for launch.
- Follow [scheduling and monitoring](DEPLOYMENT_GUIDE.md#scheduling-and-monitoring). Test the authenticated `/api/telegram/worker` manually, then schedule it with Vault and Cron. Run one scheduler and check the heartbeat. Confirm `/api/health` returns 401 without credentials and 204 with valid credentials when healthy. Test alerts and rollback.
- Run `npm run check:runtime` and complete the [launch checklist](LAUNCH_CHECKLIST.md). Keep `RAZORPAY_LIVE_APPROVED`, `TELEGRAM_SALES_REVIEWED` and `LAUNCH_APPROVED` false until the owner approves the documented results, including test payment, invitation, expiry and renewal. Run `npm run check:config` in a secure environment and rebuild with production settings.
