# StoryWallah environment setup

[Project settings](https://vercel.com/arya-s-projects-fb726185/storywallah/settings/environment-variables) · [Staging API keys](https://supabase.com/dashboard/project/ifwivxaeraxwcvaisodk/settings/api-keys) · [Example file](.env.example)

**Keep staging and production separate.** The current Vercel project has Preview settings only. Never assign staging credentials to Production or Development. Never share a private key in chat, Git, an issue, a screenshot or a browser variable. Add secrets as Sensitive values. Limit branch builds that have access to secrets to reviewed code. Use a separate Supabase project, bot, channels, gateway mode, webhook secrets and email identities for production.

## Connect the staging app

The repository uses `main` only. The previous Preview used settings scoped to `codex/phase-12`. Before the next deployment, verify that the protected Preview has the required variables and that the public catalog cannot use the staging secret. Automatic deployments from `main` are disabled in [vercel.json](vercel.json).

1. In Supabase, verify project **storywallah-staging** in Mumbai. From the API Keys screen create a server secret key. In Vercel add it under `SUPABASE_SERVICE_ROLE_KEY`, Sensitive, **Preview only**, scoped to the reviewed staging deployment. Keep it in the owner's password manager. The connector only provides publishable keys.
2. The existing staging preview uses `SITE_URL=https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app`. Confirm that the staging alias points to the new build after each CLI deployment. Keep the public read-only alias separate. Without an override, the preview derives the exact deployment URL from [Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables). Use that same hostname consistently for login and callbacks. Never infer it from an inbound request.
3. Set Supabase Authentication → URL Configuration → Site URL to this origin. Add the exact `/auth/callback` URL and a tightly scoped `/auth/callback?**` pattern for the encoded next parameter, on this origin only. Verify signup, recovery and PKCE on the browser that initiated them. Keep email confirmation enabled and anonymous accounts disabled. Configure a verified [SMTP sender](https://supabase.com/docs/guides/auth/auth-smtp) and delivery limits. The default service restricts recipients. See [redirect URL rules](https://supabase.com/docs/guides/auth/redirect-urls).
4. Deploy the reviewed commit from `main` to Preview. Set `ALLOW_READ_ONLY_PREVIEW=false` for the full test. Verify the catalog-only notice is gone and a test account can sign in. Before adding real identities, remove temporary preview sharing links and review deployment protection. Use synthetic identities on staging.
5. For Google sign-in, complete the provider setup below. Email and password sign-in remain available independently.

## Google sign-in on staging

Use [Google Auth Platform](https://console.cloud.google.com/auth/clients) with the StoryWallah staging project. Set the app name and support email, select an external audience for ordinary Gmail accounts, and add test accounts while the app is in testing. Use only the `openid`, `userinfo.email` and `userinfo.profile` scopes in the [Supabase Google guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).

Create a **Web application** client. Each redirect has a specific destination.

| Setting | Staging value |
| --- | --- |
| Google → Authorized JavaScript origins | `https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app` |
| Google → Authorized redirect URIs | `https://ifwivxaeraxwcvaisodk.supabase.co/auth/v1/callback` |
| Supabase → Site URL | `https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app` |
| Supabase → Redirect URLs | Use the [two existing staging callbacks](LAUNCH_EN.md#2-configure-supabase-auth). |

Enter the web client ID and client secret directly in [Supabase Auth → Providers → Google](https://supabase.com/dashboard/project/ifwivxaeraxwcvaisodk/auth/providers), enable Google, and save. Leave nonce verification enabled. Keep the client secret out of the app, Vercel, chat and Git. Use a different client and the production project's own callback when launching.

The branch-specific `AUTH_GOOGLE_ENABLED=true` lets the protected app check the Supabase provider status. Login and registration show **Continue with Google** only when Google is enabled in Supabase. The status is cached for 60 seconds. Refresh after the cache updates. To disable this option in the app, set the flag to false and redeploy.

To test, sign out of StoryWallah and open [staging login](https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app/admin/login) in a browser signed into the Vercel team. Pick the same verified Google email as the existing owner. Check that the previous user ID, library and Admin access are intact under [Supabase identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking). A separate customer account must have no staff permissions. Test cancellation and password sign-in too. Use a [passkey or two-step verification](https://support.google.com/accounts/answer/185839) on Google and keep a unique password on the email login.

## Variable reference

No `NEXT_PUBLIC_*` variable is required. Next reads these on the server. The site origin, publisher key, bot username, support address and checkout key ID are public identifiers. Never interchange the public and privileged Supabase keys.

| Names | Purpose and required setting |
| --- | --- |
| `APP_ENV`, `SITE_URL` | local, staging or production. Hosted origins require HTTPS. Production must set an explicit canonical origin. Rebuild after changes. |
| `ALLOW_DEMO_CATALOG`, `ALLOW_READ_ONLY_PREVIEW` | The first must be false on hosted builds. The second allows only Vercel Preview with staging data, payments disabled and no server key to serve a read-only catalog. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Matching project API origin and sb_publishable_ key. Public data uses RLS. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server secret for cart, private media, payments and workers. Use a dedicated sb_secret_ key. |
| `AUTH_SECRET`, `AUTH_GOOGLE_ENABLED` | Private recovery signing and rate-limit secret, and provider toggle. |
| `HEALTH_CHECK_SECRET`, `TELEGRAM_WORKER_SECRET` | Separate read-only monitor and worker bearers. Provision corresponding copies in the monitor and scheduler. Initial Vercel secrets are Sensitive. To pair a new caller rotate both ends of its own credential together. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` | All three or none. Username without @. Secret independent of bot and worker. |
| `TELEGRAM_SUPPORT`, `TELEGRAM_TEMPLATES_REVIEWED` | Optional verified @username. False sends generic account updates over Telegram. Publish only reviewed transactional templates there. |
| `RAZORPAY_MODE`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | disabled with blank credentials, test with matching staging keys, or live with separately approved credentials. |
| `RAZORPAY_LIVE_APPROVED`, `TELEGRAM_SALES_REVIEWED`, `LAUNCH_APPROVED` | All default false. Only the owner can authorize each after recording evidence. |
| `RESEND_API_KEY`, `NOTIFICATION_FROM` | Both or neither. Verify sender DNS. Missing settings skip application email. Configure Auth SMTP separately. |
| `AUTOMATION_CONCURRENCY`, `ERROR_MONITORING` | Start with 2 per pool, range 1–8. Use logs for sanitized runtime events. |

Generate each random private value separately with `openssl rand -hex 32`. Use provider-issued API keys as provided. Keep local overrides in ignored `.env.local`. Run `npm run check:runtime` for the current environment and `npm run check:config` only as a commercial launch check. Neither command contacts a provider. Next startup and the Vercel build reject invalid or mixed-mode configurations. Empty production credentials must keep payment mode disabled.

Test-only inputs include `CHROMIUM_PATH`, `PREVIEW_URL`, `SW_CART_STATE`, `SW_MEDIA_STATE`, `SW_TEST_INBOX` and `SW_AUDIT_AXE`. Never expose test credentials or a protected share URL in Git or client code.
