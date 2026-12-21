"use server";
import { guard, list } from "./server";
import {
  fields,
  toggles,
  numeric,
  dates,
  choices,
  editable,
} from "@/shared/admin/schema";
import { revalidatePath } from "next/cache";
import { embed } from "@/shared/media/types";
import Papa from "papaparse";
export async function save(
  section: string,
  input: Record<string, unknown>,
  action: string,
) {
  const { client, role } = await guard(section);
  if (!editable(section, role) || !Object.hasOwn(fields, section))
    return { error: "Permission denied." };
  const payload: Record<string, unknown> = {};
  if (section === "media" && action === "replace")
    payload.replacement = String(input.replacement);
  if (input.id) payload.id = String(input.id);
  for (const k of fields[section].split(" ")) {
    if (!(k in input) || (k === "channels" && role === "finance")) continue;
    const raw = String(input[k] ?? "").trim();
    if (["social", "telegram"].includes(k) && raw) {
      try {
        const url = new URL(raw);
        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          raw.length > 2048
        )
          throw Error();
      } catch {
        return {
          error: "Enter a valid HTTPS link without embedded account details.",
        };
      }
    }
    if (k === "external_url" && raw && !embed(raw))
      return {
        error:
          "Use https://youtu.be/VIDEO_ID, a YouTube watch URL or https://vimeo.com/ID.",
      };
    const opts = choices(section, k);
    if (opts && !opts.includes(raw)) return { error: "Invalid " + k };
    if (
      raw &&
      numeric.includes(k) &&
      (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)))
    )
      return { error: "Check " + k };
    payload[k] = toggles.includes(k)
      ? ["true", "on"].includes(raw)
      : raw || null;
    if (dates.includes(k) && raw && !Number.isFinite(Date.parse(raw)))
      return { error: "Check " + k };
  }
  const { data, error } = await client.rpc("admin_save", {
    section,
    payload,
    action_name: action,
  });
  if (error)
    return {
      error:
        error.code === "23505"
          ? "This ID, slug or code already exists."
          : error.code === "42501"
            ? "Operation not permitted."
            : error.code === "P0001"
              ? error.message
              : "Check required fields, IDs, prices, dates and episode ranges.",
    };
  revalidatePath("/", "layout");
  return { id: String(data) };
}
export async function exportRows(
  section: string,
  params: import("./server").Query,
) {
  await guard(section);
  const result = [];
  for (let page = 1; page <= 50; page++) {
    const part = await list(section, { ...params, page: String(page) });
    result.push(...part.slice(0, 20));
    if (part.length <= 20) break;
  }
  return Papa.unparse(result, { escapeFormulae: true });
}

export async function lookup(group: string, term: string) {
  if (!["stories", "categories", "media", "plans", "telegram"].includes(group))
    return [];
  return (await list(group, { q: term })).slice(0, 12).map((row) => ({
    value: String(group === "media" ? row.path : row.id),
    label:
      String(row.title || row.name || row.story_id || row.id) +
      (group === "telegram"
        ? " · " + row.first_episode + "–" + row.last_episode
        : ""),
  }));
}
export async function buildPackage(
  category: string,
  unit: string,
  n: number,
  currency: string,
): Promise<{ plans?: string[]; error?: string }> {
  const { client } = await guard("bundles");
  if (
    typeof category !== "string" ||
    category.length > 100 ||
    !["day", "month", "hour", "lifetime"].includes(unit) ||
    !Number.isInteger(n) ||
    n < 1 ||
    n > 100000
  )
    return { error: "Check the collection and duration." };
  const { data, error } = await client.rpc("package_plans", {
    category: category.trim() || null,
    unit,
    n: unit === "lifetime" ? null : n,
    cur: currency,
  });
  return error ? { error: "Could not select matching plans." } : data;
}
