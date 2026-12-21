import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { trustedRpc } from "@/backend/database";
import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";
import { configured, createClient, site } from "@/backend/auth/config";

export async function proxy(request: NextRequest) {
  // Only browser routes are matched. Provider and worker endpoints authenticate separately.
  if (
    configured &&
    request.method === "POST" &&
    request.headers.get("origin") !== site
  )
    return new NextResponse(null, {
      status: 403,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (
    configured &&
    process.env.VERCEL === "1" &&
    (request.method === "POST" || request.nextUrl.pathname.startsWith("/api/"))
  ) {
    const ip = (
      request.headers.get("x-vercel-forwarded-for") ||
      request.headers.get("x-forwarded-for") ||
      ""
    )
      .split(",")[0]
      .trim();
    const bucket = request.nextUrl.pathname.startsWith("/api/")
      ? "api"
      : /^\/(admin\/login|login|register|forgot-password|reset-password)$/.test(
            request.nextUrl.pathname,
          )
        ? "auth"
        : "actions";
    const fingerprint = createHmac("sha256", process.env.AUTH_SECRET!)
      .update("rate:" + (isIP(ip) ? ip : "unknown"))
      .digest("hex");
    const allowed = await trustedRpc(
      "api_budget",
      { bucket, fingerprint },
      z.boolean(),
    ).catch(() => null);
    if (!allowed)
      return new NextResponse(null, {
        status: allowed === null ? 503 : 429,
        headers: { "Retry-After": "60", "Cache-Control": "private, no-store" },
      });
  }
  let response = NextResponse.next({ request });
  const account = request.nextUrl.pathname.startsWith("/account");
  let verified = false;
  if (
    configured &&
    request.cookies
      .getAll()
      .some(
        (c) =>
          c.name.startsWith("sb-") &&
          c.name.includes("auth-token") &&
          !c.name.includes("verifier"),
      )
  ) {
    const client = createClient({
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const c of values) request.cookies.set(c.name, c.value);
        response = NextResponse.next({ request });
        for (const c of values)
          response.cookies.set(c.name, c.value, c.options);
        for (const [name, value] of Object.entries(headers))
          response.headers.set(name, value);
      },
    });
    const {
      data: { user },
    } = await client.auth.getUser();
    verified = Boolean(user?.email_confirmed_at && !user.is_anonymous);
  }
  if (account && !verified && request.method === "GET") {
    const target = request.nextUrl.clone();
    target.pathname = "/login";
    target.search = "";
    target.searchParams.set("next", request.nextUrl.pathname);
    const denied = NextResponse.redirect(target);
    for (const c of response.cookies.getAll()) denied.cookies.set(c);
    response = denied;
  }
  if (configured || account)
    response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: [
    "/",
    "/stories/:path*",
    "/policies/:path*",
    "/api/media",
    "/api/library",
    "/offers",
    "/cart",
    "/checkout",
    "/orders/:path*",
    "/account/:path*",
    "/admin/:path*",
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
    "/verify-email",
  ],
};
