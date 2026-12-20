"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { example, render } from "@/automation/templates";
import { control } from "./lifecycle";
import { title } from "./schema";
type Template = {
  kind: string;
  channels: string[];
  enabled: boolean;
  body: string;
};
type Job = {
  id: string;
  kind: string;
  attempts: number;
  run_at: string;
  last_error: string | null;
  entitlement_id?: string;
  user_id?: string;
  medium?: string;
  sent_at?: string;
  created_at?: string;
  state?: string;
  cancelled?: boolean;
};
export type Snapshot = {
  templates: Template[];
  reminders: number[];
  counts: Record<string, number>;
  healthy: boolean;
  started: string | null;
  completed: string | null;
  next_run: string | null;
  telegram_resume: string | null;
  jobs: Job[];
  failed: Job[];
  expiring: { id: string; story_title: string; expires_at: string }[];
  discrepancies: string[];
  checks: string[];
};
const utc = (date?: string | null) =>
  date
    ? new Date(date).toISOString().replace("T", " ").slice(0, 19) + " UTC"
    : "No record";
const fresh = {
  kind: "custom_",
  body: "{message}",
  channels: ["website"],
  enabled: true,
};
export function Automation({
  info,
  page,
  failed,
  notifications,
}: {
  info: Snapshot;
  page: number;
  failed: boolean;
  notifications: boolean;
}) {
  const [busy, start] = useTransition();
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [kind, select] = useState(info.templates[0].kind);
  const [draft, edit] = useState(info.templates[0]);
  const [hours, setHours] = useState(info.reminders.join(", "));
  const [message, write] = useState("");
  const [request, identify] = useState("");
  const saved = info.templates.find((t) => t.kind === kind);
  const dirty =
    !saved ||
    saved.body !== draft.body ||
    saved.enabled !== draft.enabled ||
    draft.channels.length !== saved.channels.length ||
    !draft.channels.every((c) => saved.channels.includes(c));
  function act(op: string, d: Record<string, unknown> = {}) {
    if (
      ["broadcast", "retry", "reconcile"].includes(op) &&
      !confirm(
        op === "broadcast"
          ? "Send to all verified customers who opted in to story updates?"
          : "Confirm " + op + "?",
      )
    )
      return;
    start(async () => {
      const ok = await control(op, d).catch(() => false);
      setNotice(
        ok
          ? (
              {
                test: "Test queued for your own account.",
                template: "Template saved.",
                broadcast: "Announcement queued.",
                reminders: "Schedule saved.",
                retry: "Retry queued.",
                reconcile: "Reconciliation pass complete.",
              } as Record<string, string>
            )[op]
          : "Action failed. Check the fields, enabled channels and current job state.",
      );
      if (ok) {
        if (op === "template") select(draft.kind);
        if (op === "broadcast") {
          write("");
          identify("");
        }
        router.refresh();
      }
    });
  }
  function job(j: Job) {
    const state = j.cancelled
      ? "Skipped"
      : j.sent_at
        ? "Sent"
        : j.state || "failed";
    return (
      <details key={j.id} className="job-row">
        <summary>
          {title(j.kind)} · {j.medium || "telegram"} · {state} ·{" "}
          {utc(j.sent_at || j.created_at || j.run_at)}
        </summary>
        <p>
          Job {j.id} · {j.attempts} attempts
        </p>
        {j.user_id && (
          <Link href={"/admin/customers?q=" + j.user_id}>
            Customer {j.user_id} →
          </Link>
        )}
        {j.entitlement_id && (
          <Link href={"/admin/access?q=" + j.entitlement_id}>
            Access {j.entitlement_id} →
          </Link>
        )}
        {j.created_at && <p>Created {utc(j.created_at)}</p>}
        {j.last_error && <p>{j.last_error}</p>}
        {["queued", "failed"].includes(state) && (
          <p>Next attempt {utc(j.run_at)}</p>
        )}
        {state === "failed" && (
          <button onClick={() => act("retry", { id: j.id })}>Retry now</button>
        )}
      </details>
    );
  }
  const pages =
    "/admin/notifications?status=" + (failed ? "failed" : "") + "&page=";
  return (
    <fieldset disabled={busy} className="automation">
      <div className="actions">
        <Link
          href={notifications ? "/admin/automation" : "/admin/notifications"}
        >
          {notifications ? "Automation health" : "Notification history"} →
        </Link>
        <button onClick={() => router.refresh()}>Refresh</button>
      </div>
      <div role="status">{busy ? "Working…" : notice}</div>
      {(!info.healthy ||
        info.counts.Failed > 0 ||
        info.counts["Payment checks failed"] > 0) && (
        <p role="alert">
          {!info.healthy && "Scheduler heartbeat overdue or missing. "}
          {info.counts.Failed} failed jobs ·{" "}
          {info.counts["Payment checks failed"]} failed payment checks
        </p>
      )}
      {notifications ? (
        <>
          <div className="reports">
            <section className="report">
              <h3>Message templates</h3>
              <label>
                Notification type
                <select
                  value={kind}
                  onChange={(e) => {
                    const key = e.target.value;
                    select(key);
                    edit(info.templates.find((t) => t.kind === key) ?? fresh);
                    write("");
                    identify("");
                  }}
                >
                  {info.templates.map((t) => (
                    <option key={t.kind} value={t.kind}>
                      {title(t.kind)}
                      {!t.enabled ? " · Off" : ""}
                    </option>
                  ))}
                  <option value="new">+ New announcement template</option>
                </select>
              </label>
              {kind === "new" && (
                <label>
                  Template ID · custom_ followed by lowercase letters
                  <input
                    maxLength={40}
                    value={draft.kind}
                    onChange={(e) => edit({ ...draft, kind: e.target.value })}
                  />
                </label>
              )}
              <label>
                Plain text
                <textarea
                  rows={5}
                  maxLength={1200}
                  value={draft.body}
                  onChange={(e) => edit({ ...draft, body: e.target.value })}
                />
              </label>
              <small>
                {Object.keys(example)
                  .map((k) => "{" + k + "}")
                  .join(" ")}{" "}
                · Unavailable fields display as —. Reminders require story and
                expiry.
              </small>
              <div className="actions">
                {["enabled", "website", "telegram", "email"].map((c) => (
                  <label key={c}>
                    <input
                      type="checkbox"
                      checked={
                        c === "enabled"
                          ? draft.enabled
                          : draft.channels.includes(c)
                      }
                      onChange={(e) =>
                        edit(
                          c === "enabled"
                            ? { ...draft, enabled: e.target.checked }
                            : {
                                ...draft,
                                channels: e.target.checked
                                  ? [...draft.channels, c]
                                  : draft.channels.filter((v) => v !== c),
                              },
                        )
                      }
                    />
                    {title(c)}
                  </label>
                ))}
              </div>
              <div className="actions">
                <button
                  disabled={
                    !dirty ||
                    !draft.channels.length ||
                    !draft.body.trim() ||
                    (kind === "new" &&
                      (!/^custom_[a-z_]+$/.test(draft.kind) ||
                        info.templates.some((t) => t.kind === draft.kind)))
                  }
                  onClick={() => act("template", draft)}
                >
                  Save template
                </button>
                <button
                  disabled={dirty || !draft.enabled}
                  onClick={() => act("test", { kind })}
                >
                  Send test to me
                </button>
              </div>
            </section>
            <section className="report">
              <h3>Preview · sample data</h3>
              <p className="preview">
                {render(draft.body, {
                  ...example,
                  message: message || example.message,
                })}
              </p>
              {(kind === "announcement" || kind.startsWith("custom_")) && (
                <>
                  <label>
                    Announcement for subscribers
                    <textarea
                      value={message}
                      rows={3}
                      maxLength={1000}
                      onChange={(e) => {
                        write(e.target.value);
                        identify(crypto.randomUUID());
                      }}
                    />
                  </label>
                  <button
                    disabled={dirty || !draft.enabled || !message.trim()}
                    onClick={() =>
                      act("broadcast", { kind, body: message, id: request })
                    }
                  >
                    Send announcement
                  </button>
                </>
              )}
              <h3>Expiration reminders</h3>
              <label>
                Hours before expiry
                <input
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                />
              </label>
              <p>
                Choose up to ten whole hours from 1 to 8760, separated by
                commas. Leave blank to turn off early reminders. The Expired
                template controls the final notice.
              </p>
              <button
                onClick={() =>
                  act("reminders", {
                    hours: hours.trim()
                      ? hours.split(",").map((h) => h.trim())
                      : [],
                  })
                }
              >
                Save schedule
              </button>
            </section>
          </div>
          <section className="report">
            <h3>Delivery history</h3>
            <div className="actions">
              <Link
                href={
                  failed
                    ? "/admin/notifications"
                    : "/admin/notifications?status=failed"
                }
              >
                {failed ? "Show all" : "Failures only"}
              </Link>
              {page > 1 && <Link href={pages + (page - 1)}>Previous</Link>}
              {info.jobs.length > 30 && (
                <Link href={pages + (page + 1)}>Next</Link>
              )}
            </div>
            {info.jobs.length ? (
              info.jobs.slice(0, 30).map(job)
            ) : (
              <p>No matching deliveries.</p>
            )}
          </section>
        </>
      ) : (
        <>
          <section className="report">
            <h3>Scheduler · {info.healthy ? "Healthy" : "Check worker"}</h3>
            <p>Last start · {utc(info.started)}</p>
            <p>Last success · {utc(info.completed)}</p>
            <p>Next expected tick at last check · {utc(info.next_run)}</p>
            {info.telegram_resume && (
              <p>Last Telegram retry deadline · {utc(info.telegram_resume)}</p>
            )}
            <button onClick={() => act("reconcile")}>Run reconciliation</button>
          </section>
          <div className="numbers">
            {Object.entries(info.counts).map(([label, n]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{n}</strong>
              </div>
            ))}
          </div>
          <section className="report">
            <h3>Telegram failures</h3>
            {info.failed.length ? (
              info.failed.map(job)
            ) : (
              <p>No failed fulfillment jobs.</p>
            )}
            <Link href="/admin/jobs?status=failed">All fulfillment jobs →</Link>
          </section>
          <section className="report">
            <h3>Expiring in the next seven days</h3>
            {info.expiring.length ? (
              info.expiring.map((a) => (
                <p key={a.id}>
                  <Link href={"/admin/access?q=" + a.id}>
                    {a.story_title} · {utc(a.expires_at)} →
                  </Link>
                </p>
              ))
            ) : (
              <p>No upcoming expirations.</p>
            )}
            <Link href="/admin/access?status=active">
              All active subscriptions →
            </Link>
          </section>
          <section className="report">
            <h3>Recent expiry discrepancies and unresolved payments</h3>
            {!info.discrepancies.length && !info.checks.length && (
              <p>No records.</p>
            )}
            {info.discrepancies.map((id) => (
              <p key={id}>
                <Link href={"/admin/access?q=" + id}>Check expiry · {id}</Link>
              </p>
            ))}
            {info.checks.map((id) => (
              <p key={id}>
                <Link href={"/admin/payments?q=" + id}>
                  Verify payment · {id}
                </Link>
              </p>
            ))}
          </section>
        </>
      )}
    </fieldset>
  );
}
