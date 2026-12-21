import { z } from "zod";
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const revision = z.uuid();
const entry = z.strictObject({ kind: z.enum(["plan", "bundle"]), id });
const index = z.int().min(0).max(29);
export const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("read") }),
  z.strictObject({ op: z.literal("add"), entry }),
  z.strictObject({ op: z.literal("renew"), renewal: z.uuid() }),
  z.strictObject({ op: z.literal("change"), revision, index, plan: id }),
  z.strictObject({ op: z.literal("remove"), revision, index }),
  z.strictObject({ op: z.literal("clear"), revision }),
  z.strictObject({
    op: z.literal("coupon"),
    revision,
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^(?:[A-Z0-9_-]{3,40})?$/),
  }),
  z.strictObject({
    op: z.literal("place"),
    revision,
    review: z.string().regex(/^[a-f0-9]{32}$/),
    accepted: z.literal(true),
  }),
  z.strictObject({ op: z.literal("cancel"), order: z.uuid() }),
]);
export type Command = z.input<typeof command>;
export const entries = z.array(entry).max(30);
const amount = z.int().nonnegative();
const option = z.object({
  id,
  name: z.string(),
  price: amount,
  first: z.int(),
  last: z.int(),
  unit: z.string(),
  count: z.int().nullable(),
});
const line = option.omit({ id: true }).extend({
  plan: id,
  story: id,
  title: z.string(),
  slug: id,
  cover: z.string().nullable(),
  original: amount,
  activation: z.string(),
  window: z.int().nullable(),
  channels: z.array(z.tuple([z.number(), z.number()])).nullable(),
  expiry: z.string().nullable(),
  until: z.string().nullish(),
  previous: z.string().nullable(),
  options: z.array(option).nullable(),
});
const group = z.object({
  entry: entry.extend({ renewal: z.uuid().optional() }),
  title: z.string().nullable(),
  type: z.string().nullable(),
  amount: amount,
  lines: z.array(line),
  until: z.string().nullable(),
});
const quote = z.object({
  groups: z.array(group),
  currency: z.string(),
  original: amount,
  subtotal: amount,
  bundleDiscount: z.int(),
  discount: amount,
  total: amount,
  coupon: z.string().nullable(),
  couponError: z.string().nullable(),
  error: z.string().nullable(),
  linked: z.boolean(),
  revision: revision.optional(),
  review: z.string().optional(),
});
export const result = z.object({
  quote: quote.optional(),
  notice: z.string().nullish(),
  rejected: z.boolean().optional(),
  failure: z.string().optional(),
  guest: z.uuid().nullish(),
  order: z.uuid().optional(),
});
export type Quote = z.infer<typeof quote>;
export type Line = z.infer<typeof line>;
export type Result = Omit<z.infer<typeof result>, "guest"> & { demo?: boolean };
export function lengthLabel(row: Pick<Line, "unit" | "count">) {
  return row.unit === "lifetime"
    ? "Lifetime"
    : row.count + " " + row.unit + (row.count === 1 ? "" : "s");
}
