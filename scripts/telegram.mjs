import { Api } from "grammy";
const {
  TELEGRAM_BOT_USERNAME: name,
  TELEGRAM_BOT_TOKEN: token,
  TELEGRAM_WEBHOOK_SECRET: secret,
  TELEGRAM_WORKER_SECRET: worker,
  SITE_URL: site,
} = process.env;
try {
  if (
    !token ||
    !name ||
    !secret ||
    !worker ||
    worker.length < 32 ||
    worker === secret ||
    worker === token ||
    secret === token ||
    !/^[\w-]{32,256}$/.test(secret) ||
    !site?.startsWith("https://") ||
    new URL(site).origin !== site
  )
    throw Error();
  const api = new Api(token);
  const bot = await api.getMe();
  if (bot.username.toLowerCase() !== name.toLowerCase()) throw Error();
  await api.setMyCommands(
    [
      { command: "start", description: "Welcome and connect your account" },
      { command: "mystories", description: "Browse your StoryWallah library" },
      { command: "access", description: "Check active story access" },
      { command: "expiry", description: "Review your expiry dates" },
      { command: "help", description: "How private access works" },
      { command: "support", description: "Contact customer support" },
    ],
    { scope: { type: "all_private_chats" } },
  );
  await api.setWebhook(site + "/api/webhooks/telegram", {
    secret_token: secret,
    allowed_updates: [
      "message",
      "callback_query",
      "chat_join_request",
      "chat_member",
      "my_chat_member",
    ],
  });
  const info = await api.getWebhookInfo();
  if (info.url !== site + "/api/webhooks/telegram") throw Error();
  console.log(
    "Registered StoryWallah commands and webhook for @" + bot.username,
  );
} catch {
  console.error(
    "Setup failed. Check the HTTPS origin, bot username, secrets and Telegram connection.",
  );
  process.exitCode = 1;
}
