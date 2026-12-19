import "server-only";
import { Api, InlineKeyboard } from "grammy";
import type { Update } from "grammy/types";
import { z } from "zod";
import { hash, tg, write } from "./core";
import { join, recordMember } from "./delivery";
const commands = [
  "start",
  "mystories",
  "access",
  "expiry",
  "help",
  "support",
] as const;
export async function handle(api: Api, update: Update) {
  const request = update.chat_join_request;
  if (request) {
    await join(
      api,
      { tid: request.from.id, chat: request.chat.id },
      request.invite_link?.invite_link,
    );
    return;
  }
  const bot = update.my_chat_member;
  if (bot?.chat.type === "channel") {
    const a = bot.new_chat_member;
    if (
      a.status !== "administrator" ||
      !a.can_invite_users ||
      !a.can_restrict_members
    )
      await write("bot_permission", { chat: bot.chat.id });
    return;
  }
  const change = update.chat_member;
  if (change?.chat.type === "channel" && !change.new_chat_member.user.is_bot) {
    await recordMember(api, {
      tid: change.new_chat_member.user.id,
      chat: change.chat.id,
    });
    return;
  }
  const cb = update.callback_query,
    m = update.message;
  if (cb) await api.answerCallbackQuery(cb.id).catch(() => {});
  const from = cb?.from || m?.from,
    chat = cb?.message?.chat || m?.chat;
  if (!from || from.is_bot || chat?.type !== "private" || from.id !== chat.id)
    return;
  const tid = from.id;
  const [cmd, arg] = (
    cb?.data ||
    m?.text?.trim().replace(/^\//, "") ||
    "help"
  ).split(/[:\s]+/);
  const action = commands.find((k) => k === cmd.split("@")[0]) || "help";
  const menu = new InlineKeyboard()
    .text("📚 My stories", "mystories")
    .text("My access", "access")
    .row()
    .text("Expiry dates", "expiry")
    .text("Support", "support")
    .row()
    .text("How it works", "help");
  const send = (text: string) =>
    api.sendMessage(tid, "StoryWallah  ·  🎧\n\n" + text, {
      reply_markup: menu,
      protect_content: true,
      link_preview_options: { is_disabled: true },
    });
  if (action === "start" && arg && /^[a-zA-Z0-9_-]{43}$/.test(arg) && !cb) {
    const name = [from.first_name, from.last_name]
      .filter(Boolean)
      .join(" ")
      .replace(/[\p{Cc}\p{Cf}]/gu, "")
      .slice(0, 70);
    const result = await tg(
      "claim_link",
      { hash: hash(arg), tid, name },
      z.object({ ok: z.boolean() }),
    );
    await send(
      result.ok
        ? "One more step. Return to the browser where you started and confirm Telegram ID " +
            tid +
            ". Only confirm if you requested this connection."
        : "That link has expired, was already used, or the account is already connected. Start a new connection in your account.",
    );
    return;
  }
  if (action === "start") {
    await send(
      "Welcome to StoryWallah. Your stories and listening dates are here.\n\nTo connect, sign in to your StoryWallah account, choose Telegram → Connect Telegram, then confirm in the same browser. Never forward a connection link.",
    );
    return;
  }
  if (action === "help") {
    await send(
      "Use My stories for your library, My access for active plans and Expiry dates for your listening windows. Open a personal invitation with the linked account and tap Request to Join. For a fresh invitation open Telegram in your StoryWallah account.",
    );
    return;
  }
  if (action === "support") {
    const contact = process.env.TELEGRAM_SUPPORT;
    await send(
      "Need help? " +
        (contact && /^@[a-zA-Z0-9_]{5,32}$/.test(contact)
          ? "Message " + contact + "."
          : "Open Customer support in your StoryWallah account.") +
        " Include the story title and issue. Never share passwords, codes or invitations.",
    );
    return;
  }
  const offset = cb && /^\d{1,5}$/.test(arg) ? Number(arg) : 0;
  const data = await tg(
    "stories",
    { tid, filter: action, offset },
    z.object({
      items: z
        .array(
          z.object({
            story_title: z.string(),
            first_episode: z.number().nullable(),
            last_episode: z.number().nullable(),
            status: z.string(),
            expires_at: z.string().nullable(),
          }),
        )
        .optional(),
    }),
  );
  if (!data.items) {
    await send(
      "Connect this account first. Open Telegram in your StoryWallah account to begin.",
    );
    return;
  }
  if (data.items.length > 8)
    menu.row().text("Next stories →", action + ":" + (offset + 8));
  const rows = data.items
    .slice(0, 8)
    .map(
      (r) =>
        r.story_title.slice(0, 110) +
        (r.first_episode
          ? " · " + r.first_episode + "–" + r.last_episode
          : "") +
        "\n" +
        r.status.replaceAll("_", " ") +
        " · " +
        (r.expires_at
          ? new Date(r.expires_at).toUTCString()
          : r.status === "active"
            ? "No expiry"
            : "No date yet"),
    );
  await send(
    {
      access: "Active access",
      mystories: "My stories",
      expiry: "Expiry dates",
    }[action] +
      "\n\n" +
      (rows.join("\n\n") || "No matching stories yet."),
  );
}
