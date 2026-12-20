# Telegram delivery and platform review

No real bot, test identity or channel is linked yet. Use a separate bot created with [BotFather](https://t.me/BotFather), two synthetic Telegram users and two empty private test channels. Keep all customer channels disconnected until sign-off.

## Configure staging

1. Set the bot token, username without @, random Telegram webhook secret and a separate worker secret in Vercel Preview and the secure operator environment. Keep the Telegram template review flag false. Never put bot tokens into browser URLs or Git.
2. Assign the bot only the necessary channel administration rights. It must be able to invite and approve users and restrict or remove members. Remove public usernames, unmanaged invitations and conflicting approval bots. Enable content protection where appropriate.
3. Set the stable HTTPS `SITE_URL`. Use a provider-reachable endpoint per [deployment guide](DEPLOYMENT_GUIDE.md). Run `npm run telegram:setup` from the secured environment. It checks getMe, registers /start, /mystories, /access, /expiry, /help and /support, then installs and verifies `/api/webhooks/telegram`. The route authenticates the [Bot API secret header](https://core.telegram.org/bots/api#setwebhook). It accepts message, callback_query, chat_join_request, chat_member and my_chat_member updates.
4. In Admin → Telegram channels, register the numeric private channel ID. Run Verify on every channel. Check bot identity, private status, can_invite_users and can_restrict_members, then map each plan's episode coverage. Recheck after any permission change. A failed check can deactivate mapped plans.
5. Sign in, choose Account → Telegram → Connect, open the bot and confirm in the initiating browser. Test expired and reused links and a different identity. Confirm a forwarded invitation cannot admit a second person. Complete the [full launch rehearsal](LAUNCH_CHECKLIST.md) including removal, retry and restoration. Review [delivery mechanics](docs/telegram.md) and [worker operation](docs/lifecycle.md). Revocation cannot remove copies already made.

## Digital goods

[Telegram’s digital goods FAQ](https://core.telegram.org/bots/payments-stars) and [developer terms](https://telegram.org/tos/bot-developers) require Stars for digital sales inside Telegram, even when the operator has a website. Keep the bot restricted to linking, existing access, delivery and support. No Razorpay buttons, prices, external checkout links or messages steering listeners to buy elsewhere. Review channel posts, support messages and editable notifications. The default sends a generic status update over Telegram.

A separate web checkout does not establish permission for this particular paid channel arrangement. Obtain a platform determination before enabling it. **If the arrangement is rejected, keep the commercial gate closed.** A Telegram-native alternative would issue Stars invoices in XTR, bind invoice payloads to the user and order, validate inventory and total at pre_checkout_query, fulfill only after successful_payment, deduplicate telegram_payment_charge_id and support /paysupport and refundStarPayment with entitlement reconciliation. Keep this ledger separate from INR. That alternative is a design for a future implementation. No Stars checkout is active.
