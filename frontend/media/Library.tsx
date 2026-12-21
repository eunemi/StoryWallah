"use client";
import { useEffect, useState, useTransition } from "react";
import { storageInfo, cleanup, limits } from "@/backend/media/actions";
import { UploadBox, FilePreview } from "./Upload";
import { sizeLabel, type Kind } from "@/shared/media/types";
import type { Row } from "@/shared/admin/schema";
import { Dialog } from "@/frontend/components/Dialogs";
import { UploadCloud, Grid2X2, List } from "lucide-react";
type Item = { name: string; bytes: number };
type Stats = {
  count: number;
  bytes: number;
  limits: Record<string, number>;
  types: Record<string, number> | null;
  largest: Item[] | null;
  recent: Item[] | null;
  unused: Item[] | null;
};
export function LibraryTools({
  role,
  grid,
  toggle,
  rows,
}: {
  role: string;
  grid: boolean;
  toggle: () => void;
  rows: Row[];
}) {
  const [info, set] = useState<Stats>(),
    [open, show] = useState(false),
    [message, say] = useState(""),
    [busy, start] = useTransition();
  useEffect(() => {
    let active = true;
    storageInfo()
      .then((v) => {
        if (active) set(v);
      })
      .catch(() => say("Storage summary unavailable."));
    return () => {
      active = false;
    };
  }, [rows]);
  return (
    <>
      <div className="media-buttons">
        <button className="hot" onClick={() => show(true)}>
          <UploadCloud /> Upload media
        </button>
        <button onClick={toggle}>
          {grid ? <List /> : <Grid2X2 />}
          {grid ? "List view" : "Grid view"}
        </button>
        <button
          disabled={busy}
          onClick={() =>
            start(async () => {
              try {
                say(
                  "Cleaned " +
                    (await cleanup()) +
                    " expired or deleted uploads.",
                );
              } catch {
                say("Storage cleanup unavailable.");
              }
            })
          }
        >
          Clean expired uploads
        </button>
      </div>
      {info && (
        <details className="storage-report">
          <summary>
            {info.count} verified files · {sizeLabel(info.bytes)} · Storage
            overview
          </summary>
          <p>
            {Object.entries(info.types || {})
              .map(([k, v]) => k + " · " + v)
              .join(" / ") || "No verified uploads yet."}
          </p>
          <div className="numbers">
            {(["recent", "largest", "unused"] as const).map((x) => (
              <div key={x}>
                <strong className="capitalize">{x}</strong>
                {info[x]?.map((f, i) => (
                  <p key={i}>
                    {f.name} · {sizeLabel(f.bytes)}
                  </p>
                )) || <p>No files</p>}
              </div>
            ))}
          </div>
          <p>
            Original uploads only. Excludes thumbnails, avatars and legacy
            paths.
          </p>
          {["owner", "administrator"].includes(role) && (
            <form
              className="media-buttons"
              onSubmit={(e) => {
                e.preventDefault();
                const vals = Object.fromEntries(
                  Array.from(new FormData(e.currentTarget), ([k, v]) => [
                    k,
                    Number(v),
                  ]),
                );
                start(async () =>
                  say(
                    (await limits(vals))
                      ? "Upload limits saved."
                      : "Check the limits.",
                  ),
                );
              }}
            >
              {Object.entries(info.limits).map(([k, v]) => (
                <label key={k}>
                  {k} · MiB
                  <input
                    name={k}
                    type="number"
                    min={1}
                    max={k === "image" ? 15 : 50}
                    defaultValue={v}
                    required
                  />
                </label>
              ))}
              <button disabled={busy}>Save limits</button>
            </form>
          )}
        </details>
      )}
      {message && <p role="status">{message}</p>}
      {open && (
        <Dialog title="Upload media" close={() => show(false)}>
          <UploadBox />
        </Dialog>
      )}
    </>
  );
}
export function AssetGrid({
  rows,
  selected,
  select,
  open,
}: {
  rows: Row[];
  selected: string[];
  select: (v: string[]) => void;
  open: (r: Row) => void;
}) {
  return (
    <div className="asset-grid">
      {rows.slice(0, 20).map((r) => (
        <article key={String(r.id)}>
          <button
            onClick={() => open(r)}
            className="asset-preview"
            aria-label={`Preview ${r.name || r.alt || r.path}`}
          >
            <FilePreview
              small
              path={String(r.path)}
              alt={String(r.alt || r.name)}
            />
          </button>
          <label>
            <input
              type="checkbox"
              checked={selected.includes(String(r.id))}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...selected, String(r.id)]
                    : selected.filter((id) => id !== r.id),
                )
              }
            />{" "}
            {r.name}
          </label>
          <span>
            {r.kind} · {r.bytes ? sizeLabel(Number(r.bytes)) : "Existing path"}{" "}
            · {r.uses} uses
          </span>
          <button onClick={() => open(r)}>Preview & edit</button>
        </article>
      ))}
    </div>
  );
}
export function AssetEditor({
  row,
  replace,
}: {
  row: Row;
  replace: (id: string) => void;
}) {
  const [next, set] = useState("");
  return (
    <div className="media-detail">
      <FilePreview path={String(row.path)} alt={String(row.alt || row.name)} />
      <p>
        {row.uses} references · {row.stories || "No linked stories"} ·{" "}
        {row.bytes ? sizeLabel(Number(row.bytes)) : "Size unavailable"}
      </p>
      <details>
        <summary>Replace file across all uses</summary>
        <UploadBox
          fixed={row.kind as Kind}
          multiple={false}
          onDone={(u) => set(u.id)}
        />
        {next && (
          <button
            onClick={() => {
              if (
                confirm(
                  "Replace this file everywhere, including published stories?",
                )
              )
                replace(next);
            }}
          >
            Apply replacement
          </button>
        )}
      </details>
    </div>
  );
}
