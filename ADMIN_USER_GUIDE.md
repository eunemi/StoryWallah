# Operating StoryWallah

[Staging admin](https://storywallah-git-codex-phase-12-arya-s-projects-fb726185.vercel.app/admin/login) · [Role matrix and workflows](docs/admin.md)

## Sign in to the admin portal

Open the staging link above. Vercel may first ask you to sign in to the team. On **Admin portal**, choose Google or enter the email and password for your staff account. StoryWallah checks your assigned role and opens the requested section if permitted. Otherwise, staff land on their first available section.

The storefront and portal share one StoryWallah session in this browser. Staff who already signed in through the storefront can choose **Account → Admin portal**. If you see **Staff access required**, choose **Sign out and switch account** and select the correct identity. Signing out ends the shared session. Registration alone grants customer access.

## First owner

The catalog preview has no owner account. Complete [authentication setup](ENVIRONMENT_SETUP.md) first. Register through email, confirm the address and sign in. Independently verify the intended owner and the UUID in Supabase Authentication → Users. Use separate accounts on staging and production.

Only the authorized database operator may run this in the correct project's SQL Editor. Replace both placeholders with verified values. No password or private API key belongs in this query.

```sql
select sw_private.bootstrap_owner('<verified Auth UUID>'::uuid, '<verified email>');
select user_id, role from public.user_roles where role='owner';
```

Confirm exactly one expected row. Sign in again and check Admin → Activity. A permanent marker rejects a second bootstrap, even if Auth later deletes the identity. Existing owner installations start locked. Ordinary registrations, service-role API calls and staff cannot run the bootstrap. Never expose sw_private in the Data API. Recover lost ownership through a verified operator incident and an audited reviewed migration. Never clear the bootstrap marker to recover an account.

## Staff and publishing

1. Each staff member registers and confirms an individual account. Owner opens Staff roles, verifies UUID and email, chooses the smallest role needed and records a reason. Test denied sections and review Activity. Set role back to customer immediately on departure and revoke sessions in Auth.
2. Create categories and a draft story. Enter a unique slug, language, episode range and accessible descriptions. Upload licensed poster, banner and audio previews with transcripts. Confirm playback and thumbnails. Follow [media controls](docs/storage.md).
3. Add plans in the correct currency, with durations, included episodes, activation rule and renewal prices. Verify private channels and map full episode coverage before enabling plans. Confirm the catalog, detail view and cart from a second account before publishing.
4. Open **Settings → Legal and business pages**. Select each page, replace the operational summary with owner-reviewed plain text, check approval and publish. Review the public page after each save. Record the approved text, effective date and author separately. These pages publish individually and immediately. Unsaved edits do not persist when switching pages.
5. Supply accurate business identity, support channels and response expectations, price and taxes, refund eligibility, cancellation deadlines, data processing, retention, deletion, distribution rights, access periods and Telegram link requirements. Have qualified counsel check applicable terms before selling. Confirm the advertised duration and expiry match the actual plan.
6. Use Orders and Payments for reconciliation. Never grant access from a screenshot. For a documented complimentary grant, extension or revocation use Customer access and enter a reason. Review failed jobs in Automation before retrying. Check support tickets, delivery status and audit logs daily. Use private test accounts for notifications.
