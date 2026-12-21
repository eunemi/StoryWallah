import "server-only";
import { getCatalog, published } from "@/backend/data/catalog";
import { cookies } from "next/headers";
import { cookieOptions } from "@/backend/auth/config";
import {
  entries,
  type Command,
  type Result,
  type Quote,
} from "@/shared/cart/model";

// Isolated local catalog preview. No order creation, coupon application or account merge.
export async function preview(input: Command, write: boolean): Promise<Result> {
  const jar = await cookies(),
    key = "sw-sample";
  const parsed = entries.safeParse(
    (() => {
      try {
        return JSON.parse(jar.get(key)?.value || "[]");
      } catch {
        return [];
      }
    })(),
  );
  const items = parsed.success ? parsed.data : [];
  if (input.op === "clear") items.length = 0;
  else if (input.op === "remove") items.splice(input.index, 1);
  else if (input.op === "add") items.push(input.entry);
  else if (input.op === "change" && items[input.index])
    items[input.index] = { kind: "plan", id: input.plan };
  else if (input.op !== "read")
    return { failure: "Connect Supabase to use checkout." };
  const groups: Quote["groups"] = [];
  const { offers } = await getCatalog();
  const seen = new Set<string>();
  let subtotal = 0,
    original = 0,
    total = 0;
  for (const entry of items) {
    const offer =
      entry.kind === "bundle"
        ? offers.find((o) => o.plan.id === entry.id)
        : null;
    const stories =
      offer?.items ||
      published
        .map((r) => r.story)
        .filter((s) => s.plans.some((p) => p.id === entry.id));
    const lines: Quote["groups"][number]["lines"] = [];
    for (const story of stories) {
      if (seen.has(story.id))
        return { failure: "This story is already in your cart." };
      seen.add(story.id);
      const options = story.plans
        .filter((p) => p.available)
        .map((p) => ({
          id: p.id,
          name: p.name,
          first: p.range.from,
          last: p.range.to,
          price: p.priceMinor,
          unit: p.durationUnit,
          count: p.durationCount,
        }));
      const plan = offer ? options[0] : options.find((p) => p.id === entry.id);
      if (!plan) continue;
      const regular =
        story.plans.find((p) => p.id === plan.id)?.originalMinor || plan.price;
      lines.push({
        ...plan,
        original: regular,
        plan: plan.id,
        title: story.title,
        story: story.id,
        slug: story.slug,
        cover: story.media.cover,
        activation: "immediate",
        window: null,
        channels: null,
        previous: null,
        expiry: null,
        options: offer ? null : options,
      });
      subtotal += plan.price;
      original += regular;
    }
    if (!lines.length) continue;
    const amount = offer?.plan.priceMinor ?? lines[0].price;
    total += amount;
    groups.push({
      entry,
      amount,
      title: offer?.title ?? null,
      type: offer ? "bundle" : null,
      until: null,
      lines,
    });
  }
  if (write)
    jar.set(key, JSON.stringify(groups.map((g) => g.entry)), {
      ...cookieOptions,
      maxAge: 604800,
    });
  return {
    demo: true,
    quote: {
      groups,
      currency: "INR",
      subtotal,
      total,
      original,
      discount: 0,
      bundleDiscount: subtotal - total,
      coupon: null,
      couponError: null,
      error: null,
      linked: false,
      revision: "11111111-1111-4111-8111-111111111111",
    },
  };
}
