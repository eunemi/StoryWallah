import "server-only";
import { z } from "zod";
import { notFound } from "next/navigation";
import { requireAccount } from "@/backend/auth/server";

export async function orderDetails(id: string) {
  if (!z.uuid().safeParse(id).success) notFound();
  const user = await requireAccount("/orders/" + id);
  const { data: o, error } = await user.client
    .from("orders")
    .select(
      "id,created_at,expires_at,status,fulfillment_status,currency,total_minor,paid_minor,discount_minor,coupon_code,order_items!order_items_order_id_user_id_fkey(story_title,plan_name,first_episode,last_episode,duration_unit,duration_count,price_minor,terms)",
    )
    .eq("user_id", user.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw Error("Unable to load this order");
  if (!o) notFound();
  const { data: summary } = await user.client.rpc("payment_summary", {
    oid: id,
  });
  return { order: o, summary, email: user.email };
}
