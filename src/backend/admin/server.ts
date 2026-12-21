import type { Snapshot } from "@/shared/admin/automation";
import "server-only";
import { requireAccount } from "@/backend/auth/server";
import { permissions, pages, route } from "@/shared/admin/schema";
import { notFound, redirect } from "next/navigation";
import { dbCheck } from "@/backend/database";
import { z } from "zod";
export const rows = z.array(
  z.record(
    z.string(),
    z.union([
      z.string(),
      z.boolean(),
      z.number(),
      z.null(),
      z.record(z.string(), z.union([z.string(), z.boolean()])),
    ]),
  ),
);
export async function guard(section: string) {
  if (!pages.includes(section)) notFound();
  const user = await requireAccount(route(section));
  if (!permissions[user.role].includes(section)) {
    if (section === "overview") {
      const first = permissions[user.role][0];
      redirect(first ? route(first) : "/admin/login");
    }
    notFound();
  }
  return user;
}
export type Query = {
  policy?: string;
  q?: string;
  page?: string;
  status?: string;
  from?: string;
  to?: string;
  period?: string;
  days?: string;
  unit?: string;
};
export async function list(section: string, params: Query = {}) {
  const { client, role } = await guard(
    section === "bestsellers" ? "analytics" : section,
  );
  const search = String(params.q ?? "").trim();
  const quick = section === "stories" && !search.startsWith("all:");
  const { data, error } = await client.rpc(
    quick ? "admin_story_page" : "admin_list",
    {
      ...(quick ? {} : { section }),
      q: (section === "stories" ? search.replace(/^all:/, "") : search).slice(
        0,
        120,
      ),
      page_no: Math.min(100000, Math.max(1, parseInt(params.page ?? "1") || 1)),
      filter_value: String(params.status ?? ""),
      since: params.from || null,
      until_day: params.to || null,
    },
  );
  dbCheck(error, "admin list");
  const result = rows.parse(data);
  if (role === "finance") for (const row of result) delete row.channels;
  return result;
}
export async function metrics(params: Query) {
  const { client } = await guard("analytics");
  const { data, error } = await client.rpc("admin_metrics", {
    period: ["day", "week", "month"].includes(params.period ?? "")
      ? params.period
      : "day",
    days_back:
      Number(params.days) === 90 ? 90 : Number(params.days) === 365 ? 365 : 30,
    unit: ["INR", "USD", "GBP", "EUR", "AED"].includes(params.unit ?? "")
      ? params.unit
      : "INR",
  });
  dbCheck(error, "metrics");
  return data as Record<string, number | null> & {
    chart: { bucket: string; amount: number }[];
    growth: { bucket: string; amount: number }[];
  };
}

export async function automationOverview(page: number, state: string) {
  const { client } = await guard("automation");
  const { data, error } = await client.rpc("lifecycle_admin", {
    op: "overview",
    d: { offset: (page - 1) * 30, state },
  });
  dbCheck(error, "automation");
  return data as Snapshot;
}
