import "server-only";
import { z } from "zod";
import { databaseReady } from "@/backend/auth/config";

export class ServiceError extends Error {
  constructor(
    readonly code:
      | "configuration"
      | "invalid_input"
      | "unavailable"
      | "invalid_result"
      | "forbidden"
      | "conflict",
    readonly operation: string,
  ) {
    super(`${operation} failed (${code})`);
  }
}
export const catalogId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
export const minor = z.int().nonnegative();
export const currency = z.enum(["INR", "USD", "EUR", "GBP", "AED"]);
export function checked<T>(
  schema: z.ZodType<T>,
  value: unknown,
  operation: string,
  output = false,
): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new ServiceError(
      output ? "invalid_result" : "invalid_input",
      operation,
    );
  return result.data;
}
export function dbCheck(error: { code?: string } | null, operation: string) {
  if (!error) return;
  const code = error.code;
  throw new ServiceError(
    code === "42501"
      ? "forbidden"
      : code === "23505"
        ? "conflict"
        : code === "22023" || code === "23514" || code === "P0002"
          ? "invalid_input"
          : "unavailable",
    operation,
  );
}
type PublicQuery =
  | "indexable_stories"
  | "shop_offers"
  | "catalog_version"
  | "catalog_facets"
  | "catalog_page"
  | "catalog_stories"
  | "catalog_bundles"
  | "related_stories";
type Internal =
  | "api_budget"
  | "service_health"
  | "lifecycle_worker"
  | "telegram_service"
  | "gateway_service"
  | "cart_service"
  | "prepare_order"
  | "record_capture"
  | "payment_record"
  | "coupon_quote"
  | "channel_access"
  | "activate_join"
  | "log_operation";
function credentials(internal: boolean) {
  if (!databaseReady) throw new ServiceError("configuration", "Supabase");
  const key = internal
    ? process.env.SUPABASE_SERVICE_ROLE_KEY
    : process.env.SUPABASE_PUBLISHABLE_KEY;
  if (
    !key ||
    (internal &&
      !/^sb_secret_[a-zA-Z0-9_-]{20,}$|^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key))
  )
    throw new ServiceError("configuration", "Supabase key");
  return {
    apikey: key,
    ...(key.startsWith("eyJ") ? { Authorization: "Bearer " + key } : {}),
  };
}
// Fixed-origin Data API requests. Public calls never inherit cookies or a user's elevated permissions.
async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  args?: object,
  internal = false,
) {
  const headers = credentials(internal);
  const op = path.split("?")[0];
  try {
    const response = await fetch(
      process.env.SUPABASE_URL + "/rest/v1/" + path,
      {
        method: args ? "POST" : "GET",
        body: args ? JSON.stringify(args) : undefined,
        headers: { ...headers, "Content-Type": "application/json" },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      },
    );
    const raw = await response.text();
    const value = raw ? JSON.parse(raw) : null;
    if (!response.ok) dbCheck(value ?? {}, op);
    return checked(schema, value, op, true);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError("unavailable", op);
  }
}
export const publicRpc = <T>(
  name: PublicQuery,
  args: object,
  schema: z.ZodType<T>,
) => request("rpc/" + name, schema, args);
export const trustedRpc = <T>(
  name: Internal,
  args: object,
  schema: z.ZodType<T>,
) => request("rpc/" + name, schema, args, true);
export function publishedId(slug: string) {
  return request(
    "stories?select=id&slug=eq." +
      checked(catalogId, slug, "slug") +
      "&limit=1",
    z.array(z.object({ id: catalogId })),
  );
}
export function publicSetting(key: string) {
  return request(
    "site_settings?select=value&key=eq." +
      checked(z.string().regex(/^[a-z_]{1,48}$/), key, "setting") +
      "&limit=1",
    z.array(z.object({ value: z.json() })),
  );
}
