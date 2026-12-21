"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowLeft,
  Tag,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Clock3,
  Send,
} from "lucide-react";
import { money } from "@/shared/domain/catalog";
import {
  lengthLabel,
  type Command,
  type Line,
  type Result,
} from "@/shared/cart/model";
import { openPayment } from "@/frontend/payments/Checkout";
import { updateCart } from "@/backend/cart/actions";

function date(raw: string) {
  return (
    new Date(raw).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}
function Renewal({ line }: { line: Line }) {
  return (
    <p className="renew-info">
      Current expiry · {line.previous ? date(line.previous) : "Expired"}
      <br />{" "}
      {line.unit === "lifetime"
        ? "Lifetime on activation"
        : "Adds " +
          lengthLabel(line) +
          " from " +
          (line.expiry
            ? date(line.expiry) + " or activation, whichever is later"
            : "activation")}
    </p>
  );
}
export function Basket({
  initial,
  email,
  payment,
  enabled,
  checkout = false,
}: {
  initial: Result;
  email?: string;
  payment?: string;
  enabled?: boolean;
  checkout?: boolean;
}) {
  const [state, set] = useState(initial),
    [error, fail] = useState(initial.failure || ""),
    [busy, start] = useTransition(),
    [code, edit] = useState(""),
    [ack, accept] = useState(false);
  const router = useRouter();
  const q = state.quote;
  const revision = q?.revision || "";
  function change(input: Command) {
    start(async () => {
      fail("");
      try {
        const next = await updateCart(input);
        if (next.failure) {
          fail(next.failure);
          return;
        }
        if (next.order) {
          if (enabled && q?.total) {
            try {
              await openPayment(
                next.order,
                email || "",
                q.groups
                  .flatMap((g) => g.lines.map((l) => l.title + " · " + l.name))
                  .join(", "),
              );
            } catch {
              /* The saved order provides retry and verification. */
            }
          }
          router.replace("/orders/" + next.order);
          router.refresh();
          return;
        }
        // Commit the new total with the revalidated basket. An earlier render
        // would let the shopper accept terms just before the revision remounts.
        start(() => {
          set(next);
          accept(false);
          if (input.op === "coupon" && !next.rejected) edit("");
        });
      } catch {
        fail("Connection lost. Refresh and check your orders before retrying.");
      }
    });
  }
  const cash = (v: number) => money(v, q?.currency);
  const blocked = !!(busy || q?.couponError || q?.error);
  const note = error || state.notice || q?.error || q?.couponError;
  return (
    <main id="main" className="wrap shop">
      <Link className="shop-back" href={checkout ? "/cart" : "/stories"}>
        <ArrowLeft size={16} />
        {checkout ? "Edit cart" : "Continue shopping"}
      </Link>
      <div className="shop-title">
        <h1>{checkout ? "Checkout" : "Your cart"}</h1>
        {q && q.groups.length > 0 && !checkout && (
          <button
            disabled={busy}
            onClick={() => {
              if (confirm("Remove all stories and offers?"))
                change({ op: "clear", revision });
            }}
          >
            Clear cart
          </button>
        )}
      </div>
      {state.demo && (
        <p className="shop-note">
          Sample catalog · Connect Supabase to use coupons and create orders.
        </p>
      )}
      {note && (
        <p className="shop-alert" role="alert">
          {note}{" "}
          <button onClick={() => change({ op: "read" })}>Refresh cart</button> ·{" "}
          <Link href="/account/orders">My orders</Link>
        </p>
      )}
      {!q ? null : !q.groups.length ? (
        <section className="cart-empty">
          <ShoppingBag size={42} />
          <h2>Your cart is empty</h2>
          <p>Choose a story and pick the access period that suits you.</p>
          <Link className="btn primary" href="/stories">
            Explore stories
          </Link>
        </section>
      ) : (
        <div className="shop-layout">
          <div className="shop-stack">
            {checkout && (
              <section className="shop-box">
                <h2>Account</h2>
                <p>{email}</p>
                <p className="shop-meta">
                  <Send size={16} />
                  {q.linked
                    ? "Telegram ownership verified"
                    : "Telegram account not linked"}
                </p>
                <p>
                  Join private channels from{" "}
                  <Link href="/account/telegram">Telegram settings</Link> after
                  confirming ownership.
                </p>
              </section>
            )}
            {q.groups.map((group, i) => (
              <article key={i} className="shop-box">
                <div className="cart-strip">
                  <span>
                    {group.entry.renewal
                      ? "Renewal"
                      : group.title
                        ? group.type === "membership"
                          ? "Membership"
                          : "Story bundle"
                        : "Story access"}
                  </span>
                  <button
                    disabled={busy}
                    aria-label={
                      "Remove " +
                      (group.title ||
                        group.lines[0]?.title ||
                        "unavailable item")
                    }
                    onClick={() => change({ op: "remove", revision, index: i })}
                  >
                    <Trash2 size={16} /> Remove
                  </button>
                </div>
                {group.title && (
                  <>
                    <h2>
                      {group.title} · {cash(group.amount)}
                    </h2>
                    <p>
                      Includes only the stories listed here. Future releases and
                      automatic billing are excluded.
                    </p>
                    {group.until && <p>Offer ends {date(group.until)}</p>}
                  </>
                )}
                {!group.lines.length && <p>Unavailable item</p>}
                {group.lines.map((l) => (
                  <div className="cart-line" key={l.story}>
                    <Image
                      src={l.cover || "/icon.svg"}
                      width={108}
                      height={148}
                      alt=""
                    />
                    <div className="cart-info">
                      <Link href={"/stories/" + l.slug}>
                        <h2>{l.title}</h2>
                      </Link>
                      <p>
                        {l.name} · Episodes {l.first}–{l.last}
                      </p>
                      <p className="shop-meta">
                        <Clock3 size={15} />
                        {lengthLabel(l)} ·{" "}
                        {l.activation === "first_join"
                          ? "From first join" +
                            (l.window ? " within " + l.window + " hours" : "")
                          : "From activation"}
                      </p>
                      <p>
                        {l.channels?.length
                          ? l.channels
                              .map(
                                ([a, b], n) =>
                                  "Channel " +
                                  (n + 1) +
                                  " · Episodes " +
                                  a +
                                  "–" +
                                  b,
                              )
                              .join(" / ")
                          : "Telegram channel assignment pending"}
                      </p>
                      {l.until && <p>Plan available until {date(l.until)}</p>}
                      {group.entry.renewal && <Renewal line={l} />}
                    </div>
                    <div className="cart-cost">
                      {!group.title && l.original > l.price && (
                        <s>{cash(l.original)}</s>
                      )}
                      <strong>
                        {group.title ? "Included" : cash(l.price)}
                      </strong>
                    </div>
                    {l.options && (
                      <label className="cart-choice">
                        Access plan
                        <select
                          aria-label={"Access plan for " + l.title}
                          disabled={busy}
                          value={l.plan}
                          onChange={(e) =>
                            change({
                              op: "change",
                              revision,
                              index: i,
                              plan: e.target.value,
                            })
                          }
                        >
                          {l.options.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name} · Episodes {o.first}–{o.last} ·{" "}
                              {lengthLabel(o)} · {cash(o.price)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                ))}
              </article>
            ))}
            {checkout && (
              <section className="shop-box">
                <h2>Purchase conditions</h2>
                <p>
                  Access grants entry to the relevant private Telegram channels
                  for the episodes and durations above. Renewals preserve
                  remaining eligible time. Channel invitations require a linked
                  account. Save your order number for support.
                </p>
                <p>
                  <Link href="/policies/terms">Terms</Link> ·{" "}
                  <Link href="/policies/privacy">Privacy</Link> ·{" "}
                  <Link href="/policies/refunds">Refund policy</Link> · Pending
                  orders can be cancelled before starting checkout with
                  Razorpay. Partial refunds retain access. Full refunds revoke
                  access for this purchase. Free orders have no amount to
                  refund. For billing issues contact{" "}
                  <Link href="/account/support">support</Link>.
                </p>
              </section>
            )}
          </div>
          <aside className="shop-box shop-total" aria-label="Order summary">
            <h2>Order summary</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                change({ op: "coupon", revision, code });
              }}
            >
              <label htmlFor="coupon">
                <Tag size={17} /> Coupon code
              </label>
              {q.coupon ? (
                <div>
                  <strong>{q.coupon}</strong>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => change({ op: "coupon", revision, code: "" })}
                  >
                    Remove code
                  </button>
                </div>
              ) : (
                <div>
                  <input
                    id="coupon"
                    disabled={busy || state.demo}
                    value={code}
                    placeholder="Enter code"
                    maxLength={40}
                    onChange={(e) => edit(e.target.value)}
                  />
                  <button disabled={busy || state.demo || !code.trim()}>
                    Apply
                  </button>
                </div>
              )}
            </form>
            <dl>
              <div>
                <dt>Subtotal</dt>
                <dd>{cash(q.original)}</dd>
              </div>
              {q.original > q.subtotal && (
                <div>
                  <dt>Plan savings</dt>
                  <dd>−{cash(q.original - q.subtotal)}</dd>
                </div>
              )}
              {q.bundleDiscount > 0 && (
                <div>
                  <dt>Bundle savings</dt>
                  <dd>−{cash(q.bundleDiscount)}</dd>
                </div>
              )}
              {q.discount > 0 && (
                <div>
                  <dt>Coupon discount</dt>
                  <dd>−{cash(q.discount)}</dd>
                </div>
              )}
              <div className="cart-final">
                <dt>Total</dt>
                <dd>{cash(q.total)}</dd>
              </div>
            </dl>
            {q.total < q.original && (
              <p className="shop-saving">
                You save {cash(q.original - q.total)}
              </p>
            )}
            {checkout && (
              <>
                <label className="policy">
                  <input
                    type="checkbox"
                    disabled={blocked || state.demo}
                    checked={ack}
                    onChange={(e) => accept(e.target.checked)}
                  />
                  I accept the purchase conditions and refund policy.
                </label>
                {q.total > 0 && (
                  <>
                    <p>{payment}</p>
                  </>
                )}
              </>
            )}
            {!email && q.coupon && (
              <p>Account eligibility is checked after sign-in.</p>
            )}
            {note && <p className="shop-alert">{note}</p>}
            <div className="cart-cta">
              <b>{cash(q.total)}</b>
              <button
                className="btn primary"
                disabled={blocked || state.demo || (checkout && !ack)}
                onClick={() =>
                  checkout
                    ? change({
                        op: "place",
                        revision,
                        review: q.review || "",
                        accepted: true,
                      })
                    : router.push(
                        email ? "/checkout" : "/login?next=%2Fcheckout",
                      )
                }
              >
                {busy
                  ? checkout && enabled
                    ? "Processing…"
                    : "Updating…"
                  : checkout
                    ? q.total
                      ? enabled
                        ? "Pay with Razorpay"
                        : "Create pending order"
                      : "Confirm free order"
                    : email
                      ? "Proceed to checkout"
                      : "Sign in to checkout"}{" "}
                <ArrowRight size={18} />
              </button>
            </div>
            <small>
              <ShieldCheck size={16} /> Prices checked again before ordering
            </small>
          </aside>
        </div>
      )}
    </main>
  );
}
