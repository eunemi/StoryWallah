import "server-only";
import { loginPath } from "./destination";
import { dbCheck } from "@/backend/database";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { createHmac, timingSafeEqual } from "node:crypto";
import { configured, cookieOptions, createClient } from "./config";

export async function authClient(write = false) {
  const jar = await cookies();
  return createClient({
    getAll: () => jar.getAll(),
    setAll(values) {
      if (write) for (const c of values) jar.set(c.name, c.value, c.options);
      // Read-only Server Components receive refreshed cookies from proxy.ts.
    },
  });
}
export const session = cache(async () => {
  const jar = await cookies();
  if (
    !configured ||
    !jar
      .getAll()
      .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"))
  )
    return null;
  const client = await authClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user?.email || !user.email_confirmed_at || user.is_anonymous)
    return null;
  const enabled = await client.rpc("account_enabled");
  dbCheck(enabled.error, "account status");
  if (enabled.data !== true) return null;
  return { client, id: user.id, email: user.email };
});

export type Role =
  "owner" | "finance" | "content" | "customer" | "administrator" | "support";
export const membership = cache(async () => {
  const verified = await session();
  if (!verified) return null;
  const { data, error } = await verified.client
    .from("user_roles")
    .select("role")
    .eq("user_id", verified.id)
    .maybeSingle();
  dbCheck(error, "account role");
  const role: Role = [
    "administrator",
    "support",
    "owner",
    "content",
    "finance",
  ].includes(data?.role)
    ? data!.role
    : "customer";
  return { ...verified, role };
});

export async function requireAccount(next = "/account") {
  const member = await membership();
  if (!member) redirect(loginPath(next) + "?next=" + encodeURIComponent(next));
  return member;
}

// Privileged routes must opt into their exact allowed roles.
export async function requireRole(allowed: readonly Role[]) {
  const member = await requireAccount();
  if (!allowed.includes(member.role)) notFound();
  return member;
}

// Separate from the login session. A reset requires a recent PKCE recovery callback.
const recovery = "sw-recovery";
function signature(id: string, expires: string) {
  return createHmac("sha256", process.env.AUTH_SECRET!)
    .update(id + "." + expires)
    .digest("hex");
}
export async function grantRecovery(id: string) {
  const expires = String(Date.now() + 600000);
  (await cookies()).set(recovery, expires + "." + signature(id, expires), {
    ...cookieOptions,
    maxAge: 600,
  });
}
export async function canRecover(id: string) {
  const [expires, proof] = ((await cookies()).get(recovery)?.value ?? "").split(
    ".",
  );
  if (
    !/^\d+$/.test(expires) ||
    Number(expires) <= Date.now() ||
    !/^[a-f0-9]{64}$/.test(proof ?? "")
  )
    return false;
  return timingSafeEqual(
    Buffer.from(signature(id, expires)),
    Buffer.from(proof),
  );
}
export async function clearRecovery() {
  (await cookies()).delete(recovery);
}
