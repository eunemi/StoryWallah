import { requestTime } from "@/account/data";
import { z } from "zod";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAccount } from "@/auth/server";
import { money } from "@/domain/catalog";
import { CartButton } from "@/cart/Controls";
import { paymentStatus, settings } from "@/payments/config";
import { PaymentControls, Receipt } from "@/payments/Checkout";
import { lengthLabel } from "@/cart/model";
export const metadata = {
  title: "Order details | StoryWallah",
  robots: { index: false, follow: false },
};
const states: Record<string, string> = {
  pending: "Pending payment",
  payment_processing: "Payment processing",
  paid: "Payment confirmed",
  failed: "Payment failed",
  cancelled: "Payment cancelled",
  free: "Free order · no payment required",
  refunded: "Payment refunded",
  partially_refunded: "Partially refunded",
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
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
  const processing = o.status === "payment_processing";
  const config = settings();
  const enabled = config && (!summary || summary.mode === config.mode);
  const expired =
    o.status === "pending" &&
    o.expires_at &&
    Date.parse(o.expires_at) <= requestTime();
  return (
    <main className="wrap shop" id="main">
      <Link className="shop-back" href="/account/orders">
        ← Purchase history
      </Link>
      <div className="shop-title">
        <h1>
          {expired
            ? "Payment window expired"
            : processing
              ? summary?.attempt === "failed"
                ? "Payment failed"
                : summary?.attempt === "authorized"
                  ? "Payment under verification"
                  : "Payment pending"
              : states[o.status] || "Order details"}
        </h1>
      </div>
      <div className="shop-layout">
        <div className="shop-stack">
          <article className="shop-box">
            <h2>Order details</h2>
            <p>{o.id}</p>
            <p>{new Date(o.created_at).toUTCString()}</p>
            {o.order_items.map((i) => (
              <div className="order-entry" key={i.story_title + i.plan_name}>
                <h3>{i.story_title}</h3>
                <p>
                  {i.plan_name} ·{" "}
                  {lengthLabel({
                    unit: i.duration_unit,
                    count: i.duration_count,
                  })}{" "}
                  · Episodes {i.first_episode}–{i.last_episode}
                </p>
                <p>
                  {i.terms.offer?.title} {money(i.price_minor, o.currency)}{" "}
                  before order discounts
                </p>
              </div>
            ))}
          </article>
          {["free", "paid", "partially_refunded"].includes(o.status) && (
            <section className="shop-box">
              <h2>
                {o.fulfillment_status === "fulfilled"
                  ? "Access fulfilled"
                  : o.fulfillment_status === "failed"
                    ? "Access delivery failed"
                    : "Access activation pending"}
              </h2>
              <p>
                {o.fulfillment_status === "pending"
                  ? "Telegram access is awaiting fulfillment. "
                  : ""}{" "}
                Private channels require verified Telegram ownership.{" "}
                <Link href="/account/telegram">Manage invitations →</Link>
              </p>
              <Link href="/account/library">My Library →</Link>
            </section>
          )}
        </div>
        <aside className="shop-box shop-total">
          <h2>Payment details</h2>
          <dl>
            <div>
              <dt>Discounts {o.coupon_code}</dt>
              <dd>{money(o.discount_minor, o.currency)}</dd>
            </div>
            <div className="cart-final">
              <dt>Total</dt>
              <dd>{money(o.total_minor, o.currency)}</dd>
            </div>
            <div>
              <dt>Paid</dt>
              <dd>{money(o.paid_minor, o.currency)}</dd>
            </div>
          </dl>
          {summary?.paid && (
            <section className="shop-stack">
              <h3>
                {summary.mode === "test" ? "Test receipt" : "Payment receipt"}
              </h3>
              <p>{summary.reference}</p>
              <p>{new Date(summary.paid).toUTCString()}</p>
              <p>Refunded · {money(summary.refunded, o.currency)}</p>
              {summary.pending && <p>Refund pending</p>}
              <Receipt />
            </section>
          )}
          {(processing || o.status === "pending") && !expired && (
            <>
              <p>
                {config && !enabled
                  ? "Order belongs to a different payment environment."
                  : paymentStatus()}
              </p>
              {!processing && o.expires_at && (
                <p>Reservation ends {new Date(o.expires_at).toUTCString()}</p>
              )}
              {enabled && (
                <PaymentControls
                  id={id}
                  email={user.email || ""}
                  processing={processing}
                  attempt={summary?.attempt}
                  label={money(o.total_minor, o.currency)}
                  description={o.order_items
                    .map((i) => i.story_title + " · " + i.plan_name)
                    .join(", ")}
                />
              )}
              {!processing && (
                <CartButton
                  label="Cancel order"
                  input={{ op: "cancel", order: id }}
                />
              )}
            </>
          )}
          <Link href="/account/support">Get support →</Link>
        </aside>
      </div>
    </main>
  );
}
