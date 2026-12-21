import { test, expect } from "@playwright/test";
import { createHmac } from "node:crypto";
import {
  authentic,
  reconcile,
  verifyCallback,
  type Purchase,
} from "../src/backend/payments/protocol";
const order: Purchase = {
  id: "f1c15b4c-995b-46fa-ae12-1f315b2fabc3",
  gateway: "order_fixture",
  attempt: "created",
  amount: 11700,
  currency: "INR",
  fresh: false,
};
const payment = {
  id: "pay_fixture",
  order_id: order.gateway,
  status: "captured",
  amount: 11700,
  currency: "INR",
  captured: true,
  created_at: 1700000000,
};
const sign = (value: string) =>
  createHmac("sha256", "fixture").update(value).digest("hex");
test("Razorpay proof binds the stored order and payment", () => {
  const proof = {
    razorpay_order_id: order.gateway,
    razorpay_payment_id: payment.id,
    razorpay_signature: sign("order_fixture|pay_fixture"),
  };
  expect(verifyCallback(order.gateway!, proof, "fixture")).toBe(payment.id);
  for (const change of [
    { razorpay_payment_id: "pay_other" },
    { razorpay_order_id: "order_other" },
    { razorpay_signature: "a".repeat(64) },
  ])
    expect(() =>
      verifyCallback(order.gateway!, { ...proof, ...change }, "fixture"),
    ).toThrow();
});
test("The webhook authenticates the exact original bytes", () => {
  const raw = '{ "event":"order.paid" }';
  expect(authentic(Buffer.from(raw), sign(raw), "fixture")).toBe(true);
  expect(authentic(JSON.stringify(JSON.parse(raw)), sign(raw), "fixture")).toBe(
    false,
  );
  expect(authentic(raw, "malformed", "fixture")).toBe(false);
  expect(authentic(raw, sign(raw), "other")).toBe(false);
});
test("Only matching captured payments can settle", () => {
  for (const state of ["failed", "created", "authorized"])
    expect(
      reconcile(order, { ...payment, status: state, captured: false }, [])
        .state,
    ).toBe(state);
  expect(reconcile(order, payment, []).state).toBe("captured");
  for (const change of [
    { amount: 1 },
    { currency: "USD" },
    { order_id: "order_other" },
    { id: "pay_other" },
    { captured: false },
  ])
    expect(() =>
      reconcile(order, { ...payment, ...change }, [], payment.id),
    ).toThrow();
});
test("Reject inconsistent refund snapshots", () => {
  const item = {
    payment_id: payment.id,
    id: "rfnd_fixture",
    amount: 11700,
    currency: "INR",
    status: "processed",
  };
  const paid = { ...payment, status: "refunded", amount_refunded: 11700 };
  expect(reconcile(order, paid, [item]).refunds).toHaveLength(1);
  for (const rows of [
    [],
    [item, item],
    [item, { ...item, id: "rfnd_other", amount: 1, status: "pending" }],
    [{ ...item, currency: "USD" }],
    [{ ...item, amount: 100 }],
    [{ ...item, payment_id: "pay_other" }],
  ])
    expect(() => reconcile(order, paid, rows)).toThrow();
});
test("Webhook endpoint fails closed without a valid signature", async ({
  request,
}) => {
  const r = await request.post("/api/webhooks/razorpay", {
    data: "{}",
    headers: { "x-razorpay-signature": "invalid" },
  });
  expect([401, 503]).toContain(r.status());
});
