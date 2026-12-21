import "server-only";
import { finish } from "@/backend/automation/rpc";
import { wake } from "@/backend/telegram/delivery";
import { z } from "zod";
import { trustedRpc } from "@/backend/database";
import { provider, CreationRejected } from "./razorpay";
import {
  purchase,
  verifyCallback,
  type Purchase,
  amount,
  paymentId,
} from "./protocol";
export function payments() {
  const api = provider();
  function rpc<T>(op: string, d: object, schema: z.ZodType<T>, actor?: string) {
    return trustedRpc(
      "gateway_service",
      { op, env: api.config.mode, actor: actor ?? null, d },
      schema,
    );
  }
  const empty = z.object({}).strict();
  async function load(
    id: string,
    op: "customer" | "staff" | "hook" | "start",
    actor?: string,
  ) {
    const o = await rpc(op, { id: z.uuid().parse(id) }, purchase, actor);
    if (o.gateway) return o;
    const g = await api.locate(o).catch(async (error) => {
      if (o.fresh && error instanceof CreationRejected)
        await rpc("rejected", { id }, empty);
      throw error;
    });
    return rpc("bind", { id, gateway: g.id }, purchase);
  }
  async function sync(o: Purchase, source: string, expected?: string) {
    const report = await api.inspect(o, expected);
    await rpc("observe", { ...o, ...report, source }, purchase);
    if (source !== "scheduler" && report.state === "captured") wake();
    return report;
  }
  async function start(id: string, actor: string) {
    const o = await load(id, "start", actor);
    if (!o.fresh) {
      const report = await sync(o, "retry");
      if (
        !["failed", "created"].includes(report.state) ||
        (await api.locate(o)).paid
      )
        return null;
    }
    return {
      key: api.config.key_id,
      order_id: o.gateway!,
      amount: o.amount,
      currency: o.currency,
    };
  }
  async function check(id: string, actor: string, proof?: unknown) {
    const o = await load(id, "customer", actor);
    const pid =
      proof === undefined
        ? undefined
        : verifyCallback(o.gateway!, proof, api.config.key_secret);
    return (await sync(o, pid ? "signature" : "refresh", pid)).state;
  }
  async function manage(
    id: string,
    actor: string,
    request?: {
      request: string;
      amount: number;
      version: number;
      reason: string;
    },
  ) {
    const o = await load(id, "staff", actor);
    const snapshot = await sync(o, "admin");
    if (!request) return snapshot.state;
    if (snapshot.state !== "captured") throw Error("No capture");
    const reservation = await rpc(
      "request",
      { id, ...request },
      z.object({ amount, request: z.uuid(), payment: paymentId }),
      actor,
    );
    if (reservation.amount !== request.amount) throw Error("Amount changed");
    const r = await api.sendRefund(
      reservation.request,
      reservation.payment,
      reservation.amount,
    );
    const result = await sync(o, "refund");
    if (!result.refunds.some((item) => item.id === r.id))
      throw Error("Awaiting refund update");
    return r.status;
  }
  async function event(data: {
    event: string;
    digest: string;
    kind: string;
    reference: string;
    order?: string;
    pay?: string;
  }) {
    const { done } = await rpc(
      "receive",
      data,
      z.object({ done: z.boolean() }),
    );
    if (done) return;
    const ref = await api.receipt(data.order, data.pay);
    if (z.uuid().safeParse(ref.id).success) {
      const o = await load(ref.id!, "hook");
      if (o.gateway !== ref.gateway) throw Error("Unknown order");
      const result = await sync(
        o,
        "webhook",
        data.kind === "payment.captured" ? data.pay : undefined,
      );
      if (data.kind.startsWith("payment.dispute.")) {
        const dispute = await api.dispute(data.reference);
        if (
          result.state !== "captured" ||
          dispute.id !== data.reference ||
          dispute.payment_id !== data.pay ||
          !dispute.status
        )
          throw Error("Dispute mismatch");
        await finish("dispute", {
          id: dispute.id,
          payment: data.pay,
          status: dispute.status,
          mode: api.config.mode,
        });
      }
      if (
        (data.kind === "payment.captured" ||
          data.kind === "order.paid" ||
          data.kind.startsWith("refund.")) &&
        result.state !== "captured"
      )
        throw Error("Awaiting capture");
      if (
        data.kind.startsWith("refund.") &&
        !result.refunds.some(
          (r) =>
            r.id === data.reference &&
            (data.kind === "refund.created" ||
              data.kind === "refund." + r.status),
        )
      )
        throw Error("Awaiting refund");
    }
    await rpc("finish", { digest: data.digest }, empty);
  }
  return {
    start,
    check,
    manage,
    event,
    reconcile: async (id: string) => sync(await load(id, "hook"), "scheduler"),
  };
}
