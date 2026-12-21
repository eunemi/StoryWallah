"use client";
import { useState, useTransition } from "react";
import { buildPackage } from "@/backend/admin/actions";
export function Package({
  currency,
  select,
}: {
  currency: string;
  select: (plans: string) => void;
}) {
  const [category, genre] = useState(""),
    [unit, period] = useState("day"),
    [count, amount] = useState(30),
    [note, set] = useState(""),
    [busy, start] = useTransition();
  return (
    <details>
      <summary>Build a genre or all-access package</summary>
      <p>
        Choose the currency below first. Leave genre empty for the entire
        published catalog. This selects current full-range plans, without
        enrolling future titles.
      </p>
      <div className="editgrid">
        <label>
          Genre name or ID
          <input
            placeholder="All stories"
            value={category}
            onChange={(e) => genre(e.target.value)}
          />
        </label>
        <label>
          Access unit
          <select value={unit} onChange={(e) => period(e.target.value)}>
            {["day", "month", "hour", "lifetime"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {unit !== "lifetime" && (
          <label>
            Duration
            <input
              type="number"
              min="1"
              value={count}
              onChange={(e) => amount(Number(e.target.value))}
            />
          </label>
        )}
      </div>
      <button
        disabled={busy}
        onClick={() =>
          start(async () => {
            const r = await buildPackage(category, unit, count, currency);
            if (r.plans) {
              select(r.plans.join(","));
              set(
                r.plans.length + " plans selected. Review them before saving.",
              );
            } else set(r.error || "No matches.");
          })
        }
      >
        Fill plan IDs
      </button>
      {note && <p role="status">{note}</p>}
    </details>
  );
}
