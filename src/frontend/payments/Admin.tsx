"use client";
import { useState, useTransition } from "react";
import { administerPayment } from "@/backend/payments/actions";
import { money } from "@/shared/domain/catalog";
export function PaymentAdmin({ row }: { row: Record<string, unknown> }) {
  const [busy, start] = useTransition(),
    [msg, set] = useState(""),
    [sent, mark] = useState(false);
  const id = String(row.order_id),
    remaining = Number(row.amount_minor) - Number(row.refunded_minor),
    pending = String(row.refund).includes("pending"),
    resume = !!row.unresolved_request;
  const max = resume ? Number(row.unresolved_amount) : remaining;
  function run(data?: object) {
    start(async () => {
      try {
        set(await administerPayment(id, data));
      } catch {
        set("Connection lost. Reconcile and reopen this record.");
      }
    });
  }
  return (
    <section className="shop-stack">
      <button disabled={busy} onClick={() => run()}>
        Reconcile with Razorpay
      </button>
      {remaining > 0 && !pending && !sent && (
        <form
          className="shop-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget),
              amount = Number(fields.get("amount"));
            if (
              !confirm(
                (resume ? "Retry the same request for " : "Refund ") +
                  money(amount, String(row.currency)) +
                  " on order " +
                  id +
                  "? A full refund revokes this order’s access.",
              )
            )
              return;
            mark(true);
            run({
              amount,
              reason: String(fields.get("reason")),
              version: Number(row.refund_version),
              request: row.unresolved_request || crypto.randomUUID(),
              confirmed: true,
            });
          }}
        >
          <label>
            Refund amount in minor units
            <input
              type="number"
              step="1"
              name="amount"
              min="1"
              max={max}
              defaultValue={max}
              readOnly={resume}
              required
            />
          </label>
          <label>
            Internal reason
            <input
              name="reason"
              required
              minLength={4}
              maxLength={240}
              readOnly={resume}
              defaultValue={resume ? String(row.unresolved_reason) : ""}
            />
          </label>
          <button disabled={busy}>
            {resume ? "Retry original request" : "Review refund"}
          </button>
        </form>
      )}
      <p role="status">{busy ? "Contacting Razorpay…" : msg}</p>
    </section>
  );
}
