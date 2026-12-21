import "server-only";
import Razorpay from "razorpay";
import {
  gatewayId,
  payment,
  paymentId,
  reconcile,
  refund,
  type Purchase,
} from "./protocol";
import { settings } from "./config";
export class CreationRejected extends Error {}
// Bound the request. A timed-out create can only be recovered by its receipt.
function bounded<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error("Gateway timeout")), 9000);
    }),
  ]).finally(() => clearTimeout(timer));
}
export function provider() {
  const config = settings();
  if (!config) throw Error("Gateway unavailable");
  const { key_id, key_secret } = config;
  const sdk = new Razorpay({ key_id, key_secret });
  async function locate(o: Purchase) {
    const data = o.gateway
      ? await sdk.orders.fetch(o.gateway)
      : o.fresh
        ? await sdk.orders
            .create({
              amount: o.amount,
              currency: o.currency,
              receipt: o.id,
              partial_payment: false,
            })
            .catch((error: unknown) => {
              if (
                error &&
                typeof error === "object" &&
                "statusCode" in error &&
                [400, 401, 403, 422].includes(Number(error.statusCode))
              )
                throw new CreationRejected();
              throw Error("Order creation interrupted");
            })
        : (await sdk.orders.all({ receipt: o.id, count: 2 })).items.find(
            (v) => v.receipt === o.id,
          );
    if (
      !data ||
      data.receipt !== o.id ||
      Number(data.amount) !== o.amount ||
      data.currency !== o.currency ||
      (o.gateway && o.gateway !== data.id)
    )
      throw Error("Order unavailable");
    return { id: gatewayId.parse(data.id), paid: data.status === "paid" };
  }
  async function inspect(o: Purchase, expected?: string) {
    const id = gatewayId.parse(o.gateway);
    const list = payment
      .array()
      .parse((await sdk.orders.fetchPayments(id)).items);
    const rank = {
      created: 0,
      failed: 1,
      authorized: 2,
      refunded: 3,
      captured: 3,
    };
    list.sort(
      (a, b) => rank[b.status] - rank[a.status] || b.created_at - a.created_at,
    );
    const target = expected || list[0]?.id;
    if (!target) return { state: "created", refunds: [] };
    const p = payment.parse(await sdk.payments.fetch(paymentId.parse(target)));
    const refunds: unknown[] = [];
    if (p.status === "captured" || p.status === "refunded") {
      for (let skip = 0; ; skip += 100) {
        const page = await sdk.payments.fetchMultipleRefund(p.id, {
          count: 100,
          skip,
        });
        refunds.push(...page.items);
        if (page.items.length < 100) break;
        if (skip >= 9900) throw Error("Too many refunds");
      }
    }
    return reconcile(o, p, refunds, target);
  }
  // The SDK's refund method does not take per-request idempotency headers.
  async function sendRefund(request: string, id: string, amount: number) {
    const res = await fetch(
      "https://api.razorpay.com/v1/payments/" + paymentId.parse(id) + "/refund",
      {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization:
            "Basic " +
            Buffer.from(key_id + ":" + key_secret).toString("base64"),
          "Content-Type": "application/json",
          "X-Refund-Idempotency": request,
        },
        body: JSON.stringify({ amount, receipt: request, speed: "normal" }),
      },
    );
    if (!res.ok) throw Error("Refund unavailable");
    const r = refund.parse(await res.json());
    if (r.payment_id !== id || r.amount !== amount || r.receipt !== request)
      throw Error("Refund mismatch");
    return r;
  }
  async function receipt(order?: string, pay?: string) {
    const id = order
      ? gatewayId.parse(order)
      : gatewayId.parse(
          (await sdk.payments.fetch(paymentId.parse(pay))).order_id,
        );
    const data = await sdk.orders.fetch(id);
    if (data.id !== id) throw Error("Order mismatch");
    return { id: data.receipt, gateway: id };
  }
  return {
    dispute: (id: string) => bounded(sdk.disputes.fetch(id)),
    locate: (o: Purchase) => bounded(locate(o)),
    inspect: (o: Purchase, id?: string) => bounded(inspect(o, id)),
    sendRefund,
    receipt: (order?: string, pay?: string) => bounded(receipt(order, pay)),
    config,
  };
}
