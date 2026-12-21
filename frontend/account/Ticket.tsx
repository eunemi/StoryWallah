"use client";
import { useActionState } from "react";
import { createTicket } from "@/backend/account/tickets";
export function Ticket() {
  const [result, action, pending] = useActionState(createTicket, {
    message: "",
    ok: false,
  });
  return (
    <form className="account-box ticket-form" action={action}>
      <h2>Send a support request</h2>
      <p>
        Include the order ID if relevant. Keep passwords, codes and card details
        private.
      </p>
      <label>
        Subject
        <input
          name="subject"
          required
          maxLength={160}
          defaultValue={result.subject}
        />
      </label>
      <label>
        How can we help?
        <textarea
          name="body"
          rows={4}
          required
          maxLength={5000}
          defaultValue={result.body}
        />
      </label>
      <button className="btn primary" disabled={pending}>
        {pending ? "Sending…" : "Send request"}
      </button>
      <p role={result.ok ? "status" : "alert"}>{result.message}</p>
    </form>
  );
}
