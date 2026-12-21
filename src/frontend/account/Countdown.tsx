"use client";
import { useState, useEffect } from "react";
export function Countdown({
  now,
  start,
  end,
}: {
  now: number;
  start: number;
  end: number;
}) {
  const [elapsed, set] = useState(0);
  useEffect(() => {
    const base = performance.now();
    const interval = setInterval(() => {
      const ms = performance.now() - base;
      set(ms);
      if (ms + now >= end) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [now, end]);
  const seconds = Math.max(0, Math.ceil((end - now - elapsed) / 1000));
  const clock = [
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  if (!seconds) return <a href="/account/library">Refresh access status</a>;
  return (
    <div className="validity">
      {seconds <= 604800 && <span className="state">Expiring soon · </span>}
      {seconds >= 86400 ? Math.floor(seconds / 86400) + "d " : ""}
      {clock}
      <progress
        aria-label="Access period remaining"
        max={Math.max(1, end - start)}
        value={seconds * 1000}
      />
    </div>
  );
}
