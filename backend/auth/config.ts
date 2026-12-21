import "server-only";
import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";

import { appOrigin, catalogPreview } from "@/backend/deployment/config.mjs";
export const site = appOrigin(process.env);
export const readOnlyPreview = catalogPreview(process.env);
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const isOrigin = (value: string) => {
  try {
    const origin = new URL(value);
    return (
      origin.origin === value &&
      (origin.protocol === "https:" ||
        (origin.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(origin.hostname)))
    );
  } catch {
    return false;
  }
};
export const databaseReady = Boolean(
  url && isOrigin(url) && key?.startsWith("sb_publishable_") && key.length > 16,
);
export const demoMode =
  isOrigin(site) &&
  !url &&
  !key &&
  !process.env.SUPABASE_SERVICE_ROLE_KEY &&
  process.env.ALLOW_DEMO_CATALOG !== "false" &&
  (site.startsWith("http://localhost:") ||
    site.startsWith("http://127.0.0.1:"));
export const configured = Boolean(
  !readOnlyPreview &&
  databaseReady &&
  isOrigin(site) &&
  (process.env.AUTH_SECRET?.length ?? 0) >= 32,
);
// Only expose the option when the Auth service can actually handle Google.
export async function googleAvailable() {
  if (!configured || process.env.AUTH_GOOGLE_ENABLED !== "true" || !key || !url)
    return false;
  try {
    const res = await fetch(url + "/auth/v1/settings", {
      headers: { apikey: key },
      next: { revalidate: 60 },
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    });
    return res.ok && (await res.json())?.external?.google === true;
  } catch {
    return false;
  }
}
export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: site.startsWith("https:"),
  path: "/",
};
export function createClient(cookies: CookieMethodsServer) {
  if (!configured || !url || !key) throw Error("Authentication unavailable");
  return createServerClient(url, key, {
    cookies,
    cookieOptions,
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          cache: "no-store",
          redirect: "error",
          signal: init?.signal ?? AbortSignal.timeout(15000),
        }),
    },
  });
}
