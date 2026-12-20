# Razorpay onboarding and verification

**Checkout is disabled on the deployed preview.** No activated merchant account or gateway credentials were available. No real or Test Mode transaction has been performed.

## Owner onboarding

1. Register directly with [Razorpay](https://razorpay.com/). Select the correct legal entity and submit the business, identity, PAN, bank and verification documents requested in its dashboard. Do not send documents or credentials to developers in chat.
2. Describe the product accurately as digital access to audio stories with private Telegram channel delivery. Ask for confirmation that the model is eligible and review the [merchant terms](https://razorpay.com/terms/). Verify rights to content, support channels, approved site, policies, tax treatment and settlement account.
3. Finish the [Telegram policy review](TELEGRAM_SETUP.md) before allowing commercial sales. Publish all eight approved pages in Settings. Never enable live keys to work around a missing test account.
4. In **Test Mode** generate a new [API key pair](https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/). Configure staging with mode test, the test key ID and secret and an independent random webhook secret. Keep approval flags false. Select automatic capture. Use a separate database and webhook for each mode. Rebuild and verify Test Mode is visible.

## Webhook and settlement

Configure the stable staging origin plus `/api/webhooks/razorpay` as the HTTPS POST endpoint. Use the matching webhook secret. Subscribe to `order.paid`, `payment.captured`, `payment.failed`, `refund.created`, `refund.processed`, `refund.failed` and supported `payment.dispute.*` events for created, under_review, action_required, won, lost and closed. Test reachability with the provider. A Vercel login response blocks delivery. See [deployment protection](DEPLOYMENT_GUIDE.md). Checkout uses the browser handler and a server action. There is no separate user-return payment URL to invent.

Follow [Standard Checkout testing](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [webhook validation](https://razorpay.com/docs/webhooks/validate-test/). The service verifies the raw body signature and order identity, fetches provider records and requires a matching captured amount and currency. The return URL alone never grants paid access. Verify an invalid signature is rejected, failed or authorized payments create no access, a retried capture creates one entitlement per item, and replaying the event creates no duplicate. Repeat with the browser closed before callback and reconcile from Admin → Payments. Verify a different customer cannot inspect the order.

Test partial and full refunds against the provider record. Full refunds remove the affected order's access, partial refunds retain it. Verify unrelated valid orders survive. Test duplicate callbacks, pending refunds, disputes and a failed worker retry. Record evidence using synthetic order references, timestamps and statuses. Exclude payloads, signatures and private details.

## Release gate

Keep `RAZORPAY_MODE=disabled` in production until KYC, written merchant eligibility, platform review, staging evidence and explicit launch authorization are complete. Provision fresh production keys and webhook, set mode live and record approvals using [environment setup](ENVIRONMENT_SETUP.md). Run `npm run check:config` inside a trusted secret environment. Never perform an unapproved live charge. For incidents stop new orders first, preserve pending payment and refund records and reconcile with the provider before resuming.
