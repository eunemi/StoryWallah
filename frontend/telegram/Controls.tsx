"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import {
  changeConnection,
  checkChannel,
  getInvitation,
  type connection,
} from "@/backend/telegram/actions";
type Review = Awaited<ReturnType<typeof connection>>;
export function Connect({
  linked,
  initial,
}: {
  linked: boolean;
  initial: Review;
}) {
  const [busy, start] = useTransition(),
    [note, set] = useState(""),
    [url, open] = useState("");
  const router = useRouter();
  const waiting =
    (!!initial?.challenge && !initial.candidate) || initial?.disconnecting;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 6000);
    return () => clearInterval(timer);
  }, [waiting, router]);
  function run(op: Parameters<typeof changeConnection>[0]) {
    if (
      op === "unlink" &&
      !confirm(
        "Remove access from the connected Telegram account? You can reconnect after removal finishes.",
      )
    )
      return;
    start(async () => {
      try {
        const result = await changeConnection(
          op,
          initial?.challenge || undefined,
        );
        set(result.message);
        open(result.url || "");
        router.refresh();
      } catch {
        set("Connection interrupted. Refresh before retrying.");
      }
    });
  }
  if (!initial)
    return (
      <>
        <p>
          Telegram is not configured yet. Your purchases remain in your library.
        </p>
        <button className="btn primary" disabled>
          Connect Telegram
        </button>
      </>
    );
  if (initial.disconnecting)
    return (
      <p role="status">
        Removing previous channel access. Reconnection will be available when
        removal finishes.
      </p>
    );
  return (
    <div className="tg-actions">
      {initial.challenge && (
        <p>
          {initial.candidate ? (
            <>
              <bdi>{initial.name}</bdi> · Telegram ID{" "}
              <strong>{initial.candidate}</strong>
              <br />
              Match this number with the bot message. Cancel if it differs.
            </>
          ) : (
            "Waiting for the bot. Return to this browser after tapping Start."
          )}
        </p>
      )}
      {note && (!initial.candidate || !url) && <p role="status">{note}</p>}
      <div className="flex flex-wrap gap-3">
        {linked ? (
          <button
            disabled={busy}
            className="btn outline-btn"
            onClick={() => run("unlink")}
          >
            Disconnect account
          </button>
        ) : initial.candidate ? (
          <button
            disabled={busy}
            className="btn primary"
            onClick={() => run("confirm")}
          >
            Confirm this Telegram ID
          </button>
        ) : url && initial.challenge ? (
          <a
            className="btn primary"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Send size={17} /> Open Telegram
          </a>
        ) : (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => run("begin")}
          >
            {busy
              ? "Preparing…"
              : initial.challenge
                ? "Generate new link"
                : "Connect Telegram"}
          </button>
        )}
        {initial.challenge && (
          <button
            className="btn outline-btn"
            disabled={busy}
            onClick={() => run("cancel")}
          >
            Cancel request
          </button>
        )}
      </div>
    </div>
  );
}
export function Join({ code }: { code: string }) {
  const [busy, start] = useTransition(),
    [url, set] = useState(""),
    [error, fail] = useState(false);
  return (
    <div className="tg-actions">
      {url ? (
        <>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn primary"
          >
            Request to join ↗
          </a>
          <button onClick={() => set("")}>Replace expired link</button>
        </>
      ) : (
        <button
          className="btn outline-btn"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const link = await getInvitation(code).catch(() => null);
              set(link || "");
              fail(!link);
            })
          }
        >
          {busy ? "Preparing…" : "Get join link"}
        </button>
      )}
      {error && (
        <p role="status">
          No new link available. Check your membership or retry in a minute.
        </p>
      )}
    </div>
  );
}
export function ChannelControls({ id }: { id: string }) {
  const [busy, start] = useTransition(),
    [message, set] = useState("");
  function run(disable: boolean) {
    if (
      disable &&
      !confirm(
        "Disable this channel, deactivate mapped plans and remove members without other valid access?",
      )
    )
      return;
    start(async () => {
      set(await checkChannel(id, disable));
    });
  }
  return (
    <section className="tg-actions">
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} onClick={() => run(false)}>
          Verify and enable
        </button>
        <button disabled={busy} onClick={() => run(true)}>
          Disable channel
        </button>
      </div>
      <p role="status">{busy ? "Checking…" : message}</p>
    </section>
  );
}
