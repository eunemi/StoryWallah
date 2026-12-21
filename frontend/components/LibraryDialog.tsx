"use client";
import { useEffect, useState } from "react";
import type { Story } from "@/shared/domain/catalog";
import Link from "next/link";
import { Cards } from "./Stories";
import { useLibrary } from "./library";
import { Dialog } from "./Dialogs";
export function Library({ close }: { close: () => void }) {
  const { saved, persistent } = useLibrary();
  const [limit, setLimit] = useState(24);
  const [retry, setRetry] = useState(0);
  const [items, setItems] = useState<Story[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const result: Story[] = [];
      for (let i = 0; i < Math.min(limit, saved.length); i += 24) {
        const params = new URLSearchParams(
          saved.slice(i, i + 24).map((id) => ["id", id]),
        );
        const r = await fetch("/api/library?" + params, {
          signal: controller.signal,
        });
        if (!r.ok) throw new Error("Library unavailable");
        result.push(...(await r.json()));
      }
      if (!controller.signal.aborted) setItems(result);
    }
    load().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [saved, limit, retry]);
  return (
    <Dialog title="My Library" close={close} wide>
      <p className="note">
        Bookmarks are saved{" "}
        {persistent ? "in this browser" : "only until you refresh"}.{" "}
        <Link
          href="/login?next=%2Faccount%2Flibrary"
          className="text-gold"
          onClick={close}
        >
          Sign in for your account library
        </Link>
        .
      </p>
      {failed ? (
        <p role="alert">
          Library couldn’t load.{" "}
          <button
            onClick={() => {
              setFailed(false);
              setRetry((n) => n + 1);
            }}
          >
            Retry
          </button>
        </p>
      ) : !items ? (
        <p role="status">Loading bookmarks…</p>
      ) : items.length === 0 ? (
        <p>Your library is empty. Bookmark a story to find it here.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-7">
          <Cards items={items} onVisit={close} />
        </div>
      )}
      {saved.length > limit && (
        <button
          className="btn outline-btn mt-5"
          onClick={() => setLimit((l) => l + 24)}
        >
          Load more
        </button>
      )}
    </Dialog>
  );
}
