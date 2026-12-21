import type { Instrumentation } from "next";
import { invalidSettings } from "@/backend/deployment/config.mjs";

export function register() {
  const failures = invalidSettings(process.env);
  if (failures.length)
    throw Error(
      "Invalid StoryWallah environment. Check " + failures.join(", "),
    );
}

// Keep request URLs, dynamic segments, headers, messages and stack data out of these events.
export const onRequestError: Instrumentation.onRequestError = (
  _error,
  _request,
  context,
) => {
  console.error(
    JSON.stringify({
      event: "request_failed",
      handler: context.routeType,
      router: context.routerKind,
    }),
  );
};
