import "server-only";
import { Api, InlineKeyboard } from "grammy";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  apiError,
  config,
  hash,
  identity,
  permissions,
  retry,
  telegramApi,
  tg,
  write,
} from "./core";
import { after } from "next/server";
type Pair = { tid: number; chat: number; eid?: string };
const inspect = (pair: Pair) =>
  tg(
    "inspect",
    pair,
    z.object({
      managed: z.boolean().optional(),
      authorized: z.boolean().optional(),
      eligible: z.boolean().optional(),
      title: z.string().nullish(),
      first: identity.nullish(),
      last: identity.nullish(),
      until: z.string().nullish(),
      sent: z.boolean().optional(),
    }),
  );
export async function recordMember(api: Api, pair: Pair) {
  const { chat, tid } = pair;
  const access = await inspect(pair);
  if (!access.managed) return;
  const member = await api.getChatMember(chat, tid);
  if (member.status === "administrator" || member.status === "creator")
    return member.status;
  if (
    member.status === "member" ||
    (member.status === "restricted" && member.is_member)
  ) {
    const result = await tg(
      "member",
      { ...pair, status: "joined" },
      z.object({ remove: z.boolean().optional() }),
    );
    if (!result.remove) return "joined";
    if ((await inspect(pair)).authorized) return;
    await api.banChatMember(chat, tid);
  }
  await tg(
    "member",
    { ...pair, status: member.status === "left" ? "left" : "removed" },
    z.object({}),
  );
  return member.status;
}
export async function invite(api: Api, pair: Pair, notify: boolean) {
  const { chat, tid } = pair;
  const item = await inspect(pair);
  if (!item.eligible) {
    if (item.managed && !item.authorized) await recordMember(api, pair);
    return;
  }
  if (notify && item.sent) return;
  if (!(await permissions(api, chat))) {
    await write("bot_permission", { chat });
    throw Error("Channel unavailable");
  }
  const status = await recordMember(api, pair);
  if (status === "joined" || status === "administrator" || status === "creator")
    return;
  if (status === "kicked")
    await api.unbanChatMember(chat, tid, { only_if_banned: true });
  const expiry = Math.floor(
    Math.min(
      Date.now() + 900000,
      item.until ? Date.parse(item.until) : Infinity,
    ) / 1000,
  );
  if (expiry <= Date.now() / 1000 + 2) return;
  const link = await api.createChatInviteLink(chat, {
    creates_join_request: true,
    expire_date: expiry,
    name: "StoryWallah · access",
  });
  const url = link.invite_link;
  const digest = hash(url);
  try {
    if (
      !link.creates_join_request ||
      link.is_revoked ||
      !url.startsWith("https://t.me/")
    )
      throw Error("Unsafe link");
    await write("issue", { ...pair, hash: digest, expiry });
    if (notify) {
      await api.sendMessage(
        tid,
        "📚 StoryWallah\n" +
          item.title +
          "\nEpisodes " +
          item.first +
          "–" +
          item.last +
          "\n\nRequest access with this Telegram account. This personal link expires within 15 minutes. Get a new one from your library.",
        {
          protect_content: true,
          reply_markup: new InlineKeyboard().url("Request to join", url),
        },
      );
      await write("sent", { ...pair, hash: digest });
    }
    return url;
  } catch (e) {
    await api.revokeChatInviteLink(chat, url).catch(() => {});
    throw e;
  }
}
export async function join(api: Api, pair: Pair, url?: string) {
  const { chat, tid } = pair;
  const access = await inspect(pair);
  if (!access.managed) return;
  if (url && access.authorized && !(await permissions(api, chat))) {
    await write("bot_permission", { chat });
    await api.declineChatJoinRequest(chat, tid);
    return;
  }
  const decision = url
    ? await tg(
        "authorize",
        { ...pair, hash: hash(url) },
        z.object({ eid: z.uuid().optional() }),
      )
    : {};
  if (!decision.eid || !url) {
    try {
      await api.declineChatJoinRequest(chat, tid);
    } catch (e) {
      if (apiError(e) !== 400) throw e;
    }
    return;
  }
  try {
    await api.approveChatJoinRequest(chat, tid);
  } catch (e) {
    if (apiError(e) !== 400) throw e;
  }
  const status = await recordMember(api, pair);
  if (status === "joined")
    await api.revokeChatInviteLink(chat, url).catch(() => {});
}
const task = z.object({
  eid: z.uuid(),
  tid: identity.nullable(),
  chats: z.array(z.number().int().negative()),
  future: z.boolean().nullable(),
  kind: z.enum(["grant", "recheck"]),
  attempts: identity,
});
export async function drain(limit = 6) {
  const api = telegramApi();
  let count = 0;
  for (; count < limit; count++) {
    const lease = randomUUID();
    const removal = await tg(
      "remove",
      { lease },
      z.union([
        z.object({ tid: identity, chat: z.number().int().negative() }),
        z.strictObject({}),
      ]),
    );
    if ("tid" in removal) {
      await api.banChatMember(removal.chat, removal.tid);
      await write("removed", { lease });
      continue;
    }
    const job = await tg(
      "work",
      { lease },
      z.union([task, z.strictObject({})]),
    );
    if (!("eid" in job)) break;
    try {
      if (job.tid && !job.future) {
        if (!job.chats.length && job.kind === "grant")
          throw Error("Missing coverage");
        for (const chat of job.chats) {
          const pair = { tid: job.tid, eid: job.eid, chat };
          if (job.kind === "grant") await invite(api, pair, true);
          else await recordMember(api, pair);
        }
      }
      await write("finish", { lease });
    } catch (e) {
      const delay =
        retry(e) || Math.min(3600, 10 * 2 ** Math.min(job.attempts, 9));
      const error = apiError(e)
        ? "Telegram " + apiError(e)
        : "Delivery unavailable";
      await write("finish", { lease, error, delay });
      console.warn({ task: "telegram", error, delay });
      if (retry(e)) break;
    }
  }
  return count;
}
export function wake() {
  if (config())
    after(async () => {
      try {
        await drain(3);
      } catch (e) {
        console.warn({ task: "telegram", code: apiError(e) });
      }
    });
}
