import "server-only";
import { verifiedRemoval } from "./removal";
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
import { finish, paused, work } from "@/backend/automation/rpc";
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
const removalAllowed = async (pair: Pair) =>
  work("may_remove", pair, z.boolean());
export async function recordMember(api: Api, pair: Pair) {
  const { chat, tid } = pair;
  const access = await inspect(pair);
  if (!access.managed) return;
  const member = await api.getChatMember(chat, tid);
  if (member.status === "administrator" || member.status === "creator") {
    if (!access.authorized && pair.eid) throw Error("Protected member");
    return member.status;
  }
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
    const status = await verifiedRemoval(
      api,
      chat,
      tid,
      () => removalAllowed(pair),
      () => finish("repair", { tid }),
    );
    if (status)
      await write("member", {
        ...pair,
        status: status === "left" ? "left" : "removed",
      });
    return status;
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
    if (item.managed && !item.authorized) {
      if (!(await removalAllowed(pair))) throw Error("Channel unavailable");
      await recordMember(api, pair);
    }
    return;
  }
  // Reconcile a missing member without repeatedly sending expired links.
  const notified =
    notify && (item.sent || (await work("invited", pair, z.boolean())));
  if (!(await permissions(api, chat))) {
    await write("bot_permission", { chat });
    throw Error("Channel unavailable");
  }
  const status = await recordMember(api, pair);
  if (status === "joined" || status === "administrator" || status === "creator")
    return;
  if (!(await inspect(pair)).eligible) return;
  if (status === "kicked")
    await api.unbanChatMember(chat, tid, { only_if_banned: true });
  if (notified || !(await inspect(pair)).eligible) return;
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
  if (
    !decision.eid ||
    !url ||
    !(await inspect({ ...pair, eid: decision.eid })).eligible
  ) {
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
const workDisconnect = (lease: string, tid: number) =>
  work("disconnect_check", { lease, tid }, z.object({ allowed: z.boolean() }));
export async function drain(limit = 6) {
  const api = telegramApi();
  let count = 0;
  const deadline = Date.now() + 20000;
  for (; count < limit && Date.now() < deadline; count++) {
    if (await paused()) break;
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
      try {
        if (
          !(await verifiedRemoval(
            api,
            removal.chat,
            removal.tid,
            async () => (await workDisconnect(lease, removal.tid)).allowed,
          ))
        )
          continue;
        await write("removed", { lease });
      } catch (e) {
        const delay = retry(e);
        await finish("disconnect_failed", {
          lease,
          delay,
          error: apiError(e)
            ? "Telegram " + apiError(e)
            : "Unconfirmed removal",
        });
        if (delay) {
          await finish("throttle", { delay });
          break;
        }
      }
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
        const { done } = await work(
          "progress",
          { lease },
          z.object({ done: z.array(z.number()) }),
        );
        for (const chat of job.chats) {
          if (done.includes(chat)) continue;
          if (Date.now() >= deadline) {
            await finish("yield", { lease });
            return count;
          }
          if (!(await work("current", { lease, tid: job.tid }, z.boolean())))
            break;
          const pair = { tid: job.tid, eid: job.eid, chat };
          if (job.kind === "grant") await invite(api, pair, true);
          else await recordMember(api, pair);
          await finish("checkpoint", { lease, chat });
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
      if (retry(e)) {
        await finish("throttle", { delay });
        break;
      }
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
