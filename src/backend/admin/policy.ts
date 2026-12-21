import "server-only";
import { databaseReady } from "@/backend/auth/config";
import { publicSetting } from "@/backend/database";
import type { Policy } from "@/shared/domain/policies";
import { cache } from "react";

export const publishedPolicy = cache(async (slug: Policy) => {
  if (!databaseReady) return null;
  const value = (await publicSetting("policy_" + slug))[0]?.value;
  return typeof value === "string" && value.trim() ? value : null;
});
