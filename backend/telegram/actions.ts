"use server";
import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cookieOptions } from "@/backend/auth/config";
import { requireAccount } from "@/backend/auth/server";
import { guard } from "@/backend/admin/server";
import {
  config,
  hash,
  identity,
  links,
  permissions,
  telegramApi,
  tg,
  write,
} from "./core";
import { invite, wake } from "./delivery";
const key = "sw-tg-session";
const path = "/account/telegram";
export async function connection() {
  const { id: user } = await requireAccount(path);
  if (!config()) return null;
  const browser = hash((await cookies()).get(key)?.value || "");
  return tg(
    "review",
    { user, browser },
    z.object({
      challenge: z.uuid().nullable(),
      name: z.string().nullable(),
      candidate: identity.nullable(),
      until: z.string().nullable(),
      disconnecting: z.boolean().nullable(),
    }),
  );
}
export async function changeConnection(
  op: "begin" | "confirm" | "cancel" | "unlink",
  challenge?: string,
): Promise<{ url?: string; message: string }> {
  const { id: user } = await requireAccount(path);
  const env = config();
  if (!env) return { message: "Telegram is unavailable." };
  const jar = await cookies();
  try {
    z.enum(["begin", "confirm", "cancel", "unlink"]).parse(op);
    if (op === "begin") {
      const bot = await telegramApi().getMe();
      if (bot.username?.toLowerCase() !== env.name.toLowerCase()) throw Error();
      const token = randomBytes(32).toString("base64url"),
        browser = randomBytes(32).toString("base64url");
      await write(op, { user, hash: hash(token), browser: hash(browser) });
      jar.set(key, browser, { ...cookieOptions, maxAge: 600 });
      return {
        url: "https://t.me/" + env.name + "?start=" + token,
        message:
          "Open Telegram and tap Start. Return here to confirm within 10 minutes.",
      };
    }
    if (op === "unlink") await write(op, { user });
    else
      await write(op, {
        user,
        challenge: z.uuid().parse(challenge),
        browser: hash(jar.get(key)?.value || ""),
      });
    jar.delete(key);
    revalidatePath("/account", "layout");
    wake();
    return {
      message:
        op === "confirm"
          ? "Telegram connected. Check your bot messages."
          : op === "unlink"
            ? "Disconnect requested. Access must be removed before reconnecting."
            : "Request cancelled.",
    };
  } catch {
    return {
      message:
        "Could not complete the request. Check the connection, wait a minute and try a fresh link.",
    };
  }
}
export async function getInvitation(ref: string) {
  const { id: user } = await requireAccount(path);
  try {
    if (
      !config() ||
      !z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .safeParse(ref).success
    )
      throw Error();
    const row = (await links(user)).items.find(
      (v) => hash(v.eid + ":" + v.channel) === ref,
    );
    if (!row) throw Error();
    await write("limit_invite", { user });
    const url = await invite(
      telegramApi(),
      { chat: row.chat, tid: row.tid, eid: row.eid },
      false,
    );
    revalidatePath(path);
    return url || null;
  } catch {
    return null;
  }
}
export async function checkChannel(channel: string, disable: boolean) {
  const { id: user } = await guard("telegram");
  try {
    const d = { user, channel: z.uuid().parse(channel) };
    const { chat } = await tg(
      "admin",
      d,
      z.object({ chat: z.number().int().negative() }),
    );
    const ok =
      !z.boolean().parse(disable) && (await permissions(telegramApi(), chat));
    await write(ok ? "verify" : "disable", d);
    revalidatePath("/", "layout");
    wake();
    return ok
      ? "Verified and enabled. Review the plans assigned to this channel."
      : disable
        ? "Disabled. Mapped plans have been deactivated."
        : "Disabled. Check channel privacy, bot identity and administrator permissions.";
  } catch {
    return "Unable to verify. Check the bot configuration, channel ID and permissions before retrying.";
  }
}
