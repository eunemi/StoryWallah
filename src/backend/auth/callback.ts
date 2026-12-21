import "server-only";
import { NextResponse } from "next/server";
import {
  authClient,
  grantRecovery,
  clearRecovery,
} from "@/backend/auth/server";
import { site, configured } from "@/backend/auth/config";
import { afterLogin, destination, loginPath } from "@/backend/auth/destination";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const next = await destination(params.get("next"));
  const finish = (path: string) =>
    new NextResponse(null, {
      status: 303,
      headers: {
        Location: configured ? new URL(path, site).href : path,
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  const invalid = () =>
    finish(
      loginPath(next) + "?error=callback&next=" + encodeURIComponent(next),
    );
  if (params.get("error") === "access_denied")
    return finish(
      loginPath(next) + "?error=cancelled&next=" + encodeURIComponent(next),
    );
  if (!configured || !code || params.has("error")) return invalid();
  const client = await authClient(true);
  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.user?.email_confirmed_at) return invalid();
  await clearRecovery();
  if ("redirectType" in data && data.redirectType === "recovery") {
    await grantRecovery(data.user.id);
    return finish("/reset-password?next=" + encodeURIComponent(next));
  }
  return finish(afterLogin(next));
}
