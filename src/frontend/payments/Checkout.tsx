"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { beginPayment, checkPayment } from "@/backend/payments/actions";

type Widget = new (options: object) => {
  open: () => void;
  close?: () => void;
  on: (name: string, handler: () => void) => void;
};
declare global {
  interface Window {
    Razorpay?: Widget;
  }
}
let script: Promise<Widget> | undefined;
async function checkoutScript() {
  if (window.Razorpay) return window.Razorpay;
  script ??= new Promise<Widget>((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = "https://checkout.razorpay.com/v1/checkout.js";
    const timeout = setTimeout(() => reject(Error("Checkout timeout")), 15000);
    tag.onload = () => {
      clearTimeout(timeout);
      if (window.Razorpay) resolve(window.Razorpay);
      else reject();
    };
    tag.onerror = () => {
      clearTimeout(timeout);
      reject();
    };
    document.head.appendChild(tag);
  });
  try {
    return await script;
  } catch {
    script = undefined;
    throw Error("Checkout unavailable");
  }
}
export async function openPayment(
  id: string,
  email: string,
  description: string,
) {
  const Widget = await checkoutScript();
  const order = await beginPayment(id);
  if (!order) return "Check the current payment status before retrying.";
  return new Promise<string>((resolve) => {
    let verifying = false,
      failed = false;
    const widget = new Widget({
      ...order,
      name: "StoryWallah",
      description: description.slice(0, 150),
      prefill: { email },
      theme: { color: "#74512b" },
      retry: { enabled: false },
      handler: async (proof: unknown) => {
        verifying = true;
        try {
          await checkPayment(id, proof);
        } catch {
          /* Recover through the saved order. */
        } finally {
          resolve("Checking payment status…");
        }
      },
      modal: {
        ondismiss: () => {
          if (!verifying)
            resolve(
              failed
                ? "Checking payment status…"
                : "Checkout closed. Check status before retrying.",
            );
        },
      },
    });
    widget.on("payment.failed", () => {
      failed = true;
      widget.close?.();
      resolve("Checking payment status…");
    });
    widget.open();
  });
}

export function PaymentControls({
  id,
  email,
  description,
  processing,
  attempt,
  label,
}: {
  id: string;
  email: string;
  description: string;
  processing: boolean;
  attempt?: string;
  label: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    if (!processing || busy) return;
    let count = 0,
      active = true;
    const timer = setInterval(async () => {
      if (++count >= 5) clearInterval(timer);
      if (lock.current || document.hidden) return;
      lock.current = true;
      try {
        await checkPayment(id);
        if (active) router.refresh();
      } catch {
        /* Manual refresh remains available. */
      } finally {
        lock.current = false;
      }
    }, 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id, processing, busy, router]);
  async function run(pay: boolean) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (pay) setMessage(await openPayment(id, email, description));
      else if ((await checkPayment(id)) === "unverified")
        setMessage("Verification pending. Try again shortly.");
    } catch {
      setMessage("Connection interrupted. Check your order before retrying.");
    } finally {
      lock.current = false;
      setBusy(false);
      router.refresh();
    }
  }
  return (
    <div className="shop-stack">
      {attempt !== "authorized" && (
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => run(true)}
        >
          {busy
            ? "Checking…"
            : (processing ? "Retry payment" : "Pay") + " · " + label}
        </button>
      )}
      {processing && (
        <button
          className="btn outline-btn"
          disabled={busy}
          onClick={() => run(false)}
        >
          Refresh payment status
        </button>
      )}
      <small role="status">{message}</small>
    </div>
  );
}
export function Receipt() {
  return (
    <button className="btn outline-btn" onClick={() => window.print()}>
      Print or save receipt
    </button>
  );
}
