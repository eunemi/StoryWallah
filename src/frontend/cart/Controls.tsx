"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ShoppingBag } from "lucide-react";
import { updateCart } from "@/backend/cart/actions";
import type { Command } from "@/shared/cart/model";
export function CartButton({
  input,
  label = "Add to cart",
}: {
  input: Extract<Command, { op: "add" | "renew" | "cancel" }>;
  label?: string;
}) {
  const [busy, start] = useTransition(),
    [error, set] = useState("");
  const router = useRouter();
  return (
    <div className="cart-control">
      <button
        type="button"
        disabled={busy}
        className={input.op === "add" ? "btn primary" : "btn outline-btn"}
        onClick={() => {
          if (
            input.op === "cancel" &&
            !confirm("Cancel this pending order and release its coupon?")
          )
            return;
          start(async () => {
            set("");
            try {
              const res = await updateCart(input);
              if (res.failure || res.rejected) {
                set(res.failure || res.notice || "Check your cart.");
                return;
              }
              if (input.op === "cancel") router.refresh();
              else {
                router.push("/cart");
              }
            } catch {
              set("Unable to update the cart. Try again.");
            }
          });
        }}
      >
        {input.op === "add" && <ShoppingBag size={17} />}
        {busy ? "Updating…" : label}
      </button>
      {error && (
        <p role="alert">
          {error} <Link href="/cart">View cart</Link>
        </p>
      )}
    </div>
  );
}
export function MergeCart() {
  const router = useRouter();
  useEffect(() => {
    void updateCart({ op: "read" })
      .then((r) => {
        if (!r.failure) router.refresh();
      })
      .catch(() => {});
  }, [router]);
  return null;
}
