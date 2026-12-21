import "server-only";
import { z } from "zod";
import { publicRpc, catalogId, currency, minor } from "./database";
const offers = z.array(
  z.object({
    id: catalogId,
    title: z.string(),
    offer_type: z.string(),
    selling_minor: minor,
    currency,
    ends_at: z.string().nullable(),
    items: z.array(
      z.object({
        title: z.string(),
        plan: z.string(),
        first: z.int(),
        last: z.int(),
        unit: z.string(),
        count: z.int().nullable(),
      }),
    ),
  }),
);

export function shopOffers(page: number) {
  return publicRpc("shop_offers", { page_no: page }, offers);
}
