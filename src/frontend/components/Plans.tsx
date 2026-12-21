"use client";
import { CartButton } from "@/frontend/cart/Controls";
import { useState } from "react";
import { useViewer } from "@/frontend/account/Viewer";
import Link from "next/link";
import { ArrowRight, Clock3, Headphones, LockKeyhole } from "lucide-react";
import {
  discount,
  duration,
  money,
  startingPlan,
  type AccessPlan,
  type Story,
} from "@/shared/domain/catalog";
import { Dialog } from "./Dialogs";

const range = (p: AccessPlan) =>
  "Episodes " +
  p.range.from.toLocaleString("en-IN") +
  "–" +
  p.range.to.toLocaleString("en-IN");

export function PlanSelector({
  story,
  initialPlan,
  children,
}: {
  story: Story;
  initialPlan?: string;
  children: React.ReactNode;
}) {
  const { signedIn } = useViewer();
  const [plan, setPlan] = useState(
    () =>
      story.plans.find((p) => p.available && p.id === initialPlan) ??
      startingPlan(story),
  );
  const [review, setReview] = useState(false);
  const purchase = (
    <button className="btn primary" onClick={() => setReview(true)}>
      Buy access <ArrowRight size={18} />
    </button>
  );
  return (
    <div className="purchase-area">
      <div>
        <section aria-labelledby="plans-title">
          <h2 id="plans-title">Choose an access plan</h2>
          <p className="note">
            Select a plan to review it before adding to your cart.
          </p>
          <fieldset className="plan-list">
            <legend className="sr-only">Available plans</legend>
            {story.plans.map((p) => (
              <label key={p.id}>
                <input
                  type="radio"
                  name="plan"
                  value={p.id}
                  disabled={!p.available}
                  checked={plan?.id === p.id}
                  onChange={() => setPlan(p)}
                />
                <span className="plan-name">
                  {p.name}
                  {p.badge && <small>{p.badge}</small>}
                </span>
                <span className="plan-cost">
                  <b>{money(p.priceMinor, p.currency)}</b>
                  {discount(p) > 0 && p.originalMinor && (
                    <span>
                      <s>{money(p.originalMinor, p.currency)}</s> {discount(p)}%
                      off
                    </span>
                  )}
                </span>
                <span className="plan-facts">
                  <span>
                    <Clock3 />
                    {duration(p)}
                  </span>
                  <span>
                    <Headphones />
                    {range(p)}
                  </span>
                </span>
                <span className="plan-description">
                  {p.available ? p.description : "Currently unavailable"}
                </span>
              </label>
            ))}
          </fieldset>
          {!plan && <p>No plans available at the moment.</p>}
        </section>
        {children}
      </div>
      {plan && (
        <aside className="summary" aria-label="Selected plan">
          <div aria-live="polite" aria-atomic="true">
            <h2>Access summary</h2>
            <h3>{story.title}</h3>
            <p>
              {plan.name} · {duration(plan)}
            </p>
            <p>{range(plan)}</p>
            <div className="summary-price">
              <span>Total</span>
              <b>{money(plan.priceMinor, plan.currency)}</b>
            </div>
          </div>
          {purchase}
          <small>
            <LockKeyhole size={14} />
            Secure order review
          </small>
        </aside>
      )}
      {plan && (
        <div className="mobile-summary">
          <div aria-live="polite">
            <strong>
              {money(plan.priceMinor, plan.currency)} · {duration(plan)}
            </strong>
            <span>Review your plan</span>
          </div>
          {purchase}
        </div>
      )}
      {review && plan && (
        <Dialog close={() => setReview(false)} title="Review your plan">
          <p className="text-gold mb-3">
            {story.title} · {plan.name}
          </p>
          <p>
            {range(plan)} · {duration(plan)} ·{" "}
            {money(plan.priceMinor, plan.currency)}
          </p>
          <p className="note mt-4">
            A verified Telegram account is required to join. No order has been
            placed.
          </p>
          <CartButton
            input={{ op: "add", entry: { kind: "plan", id: plan.id } }}
          />
          {!signedIn && (
            <Link
              href={
                "/login?next=" +
                encodeURIComponent(
                  "/stories/" + story.slug + "?plan=" + plan.id,
                )
              }
              className="btn primary mb-3 w-full"
            >
              Sign in with this plan
            </Link>
          )}
          <button className="btn outline-btn" onClick={() => setReview(false)}>
            Back to plans
          </button>
        </Dialog>
      )}
    </div>
  );
}
