import { Policies } from "@/admin/Policies";
import { publishedPolicy } from "@/admin/policy";
import { isPolicy } from "@/domain/policies";
import { Automation, type Snapshot } from "@/admin/Automation";
import { dbCheck } from "@/backend/database";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel, Records } from "@/admin/Panel";
import { guard, list, metrics, type Query } from "@/admin/server";
import { route, title, permissions, options, type Row } from "@/admin/schema";
import { money } from "@/domain/catalog";
import "@/styles/admin.css";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const key = (await params).section?.[0];
  return {
    title:
      (key && permissions.owner.includes(key) ? title(key) : "Overview") +
      " | StoryWallah Admin",
    robots: { index: false, follow: false },
  };
}
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<Query>;
}) {
  const { section = [] } = await params;
  if (section.length > 1) notFound();
  const s = section[0] ?? "overview";
  const { role, client } = await guard(s);
  const query = await searchParams;
  const slug = isPolicy(query.policy) ? query.policy : "terms";
  if (s === "automation" || s === "notifications") {
    const page = Math.max(1, Math.min(3334, parseInt(query.page || "") || 1));
    const state = query.status === "failed" ? "failed" : "";
    const { data, error } = await client.rpc("lifecycle_admin", {
      op: "overview",
      d: { offset: (page - 1) * 30, state },
    });
    dbCheck(error, "automation");
    const info = data as Snapshot;
    const alerts = [
      !info.healthy ? "Scheduler heartbeat missing or overdue." : "",
      info.counts.Failed ? "Failed jobs need review." : "",
    ].filter(Boolean);
    return (
      <Panel section={s} role={role} alerts={alerts}>
        <Automation
          info={info}
          page={page}
          failed={!!state}
          notifications={s === "notifications"}
        />
      </Panel>
    );
  }
  const allowed = permissions[role];
  const summary = s === "analytics" || s === "overview";
  const unit = options.currency.includes(query.unit ?? "")
    ? query.unit!
    : "INR";
  const [data, rows, assets, channels, jobs, tickets] = await Promise.all([
    summary ? metrics(query) : null,
    s === "overview" ? [] : list(s, query),
    ["stories", "categories", "appearance", "settings"].includes(s)
      ? list("media")
      : [],
    s === "plans" && allowed.includes("telegram") ? list("telegram") : [],
    allowed.includes("jobs") ? list("jobs", { status: "failed" }) : [],
    allowed.includes("tickets") ? list("tickets", { status: "open" }) : [],
  ]);
  const alerts = [
    jobs.length ? "Failed fulfillment jobs need review." : "",
    tickets.length ? "Open support tickets need review." : "",
  ].filter(Boolean);
  const chart = data?.chart ?? [];
  const max = Math.max(1, ...chart.map((c) => c.amount));
  return (
    <Panel section={s} role={role} alerts={alerts}>
      {data && (
        <>
          <form className="actions">
            <select
              aria-label="Period"
              name="period"
              defaultValue={query.period}
            >
              {["day", "week", "month"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <select
              aria-label="Date range"
              name="days"
              defaultValue={query.days}
            >
              {[30, 90, 365].map((n) => (
                <option key={n} value={n}>
                  Last {n} days
                </option>
              ))}
            </select>
            <select name="unit" aria-label="Currency" defaultValue={unit}>
              {options.currency.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <button>Apply</button>
          </form>
          <div className="numbers">
            {[
              "Gross receipts",
              "Today",
              "This month",
              "Customers",
              "Published",
              "Active",
              "Expired",
              "Pending payments",
              "Failed jobs",
              "New accounts",
              "Payment success %",
              "Renewal share %",
              "Coupon uses",
            ].map((k, i) => (
              <div key={k}>
                <span>{k}</span>
                <strong>
                  {data[k] == null
                    ? "—"
                    : i < 3
                      ? money(Number(data[k]), unit)
                      : data[k]}
                </strong>
              </div>
            ))}
          </div>
          {s === "analytics" && (
            <div className="report">
              <h3>Customer growth · new accounts</h3>
              {data.growth.length ? (
                <div className="plot">
                  {data.growth.map((c) => (
                    <div key={c.bucket}>
                      <span>{c.amount}</span>
                      <div
                        style={{
                          height:
                            (120 * c.amount) /
                            Math.max(...data.growth.map((v) => v.amount)),
                        }}
                      />
                      <small>{c.bucket}</small>
                    </div>
                  ))}
                </div>
              ) : (
                <p>No registrations in this period.</p>
              )}
            </div>
          )}
          <div className="report">
            <h3>Gross receipts · {unit}</h3>
            {chart.length ? (
              <div className="plot">
                {chart.map((c) => (
                  <div key={c.bucket}>
                    <span>{money(c.amount, unit)}</span>
                    <div
                      style={{ height: Math.max(2, (120 * c.amount) / max) }}
                    />
                    <small>{c.bucket}</small>
                  </div>
                ))}
              </div>
            ) : (
              <p className="blank">No receipts in this period.</p>
            )}
          </div>
        </>
      )}
      {s === "overview" ? (
        <div className="reports">
          {["orders", "bestsellers", "access", "activity"].map((k) => (
            <Summary key={k} name={k} />
          ))}
        </div>
      ) : (
        <>
          {s === "telegram" && (
            <p>
              Bot token{" "}
              {process.env.TELEGRAM_BOT_TOKEN
                ? "configured · unverified"
                : "not configured"}
            </p>
          )}
          <Records
            key={JSON.stringify([s, query])}
            section={s}
            role={role}
            rows={rows as Row[]}
            params={query}
            assets={assets.map((a) => String(a.path))}
            channels={channels.map((c) => String(c.id))}
          />
        </>
      )}
      {s === "settings" && (
        <Policies key={slug} slug={slug} body={await publishedPolicy(slug)} />
      )}
    </Panel>
  );
}
async function Summary({ name }: { name: string }) {
  const result = await list(
    name,
    name === "access" ? { status: "active", q: "@upcoming" } : {},
  );
  return (
    <div className="report">
      <h3>
        <Link href={route(name === "bestsellers" ? "analytics" : name)}>
          {(
            {
              orders: "Recent orders",
              access: "Upcoming expirations",
              bestsellers: "Best-selling stories",
              activity: "Recent activity",
            } as Record<string, string>
          )[name] ?? title(name)}{" "}
          →
        </Link>
      </h3>
      {!result.length && <p>No records yet.</p>}
      {result.slice(0, 5).map((r, i) => (
        <div className="line" key={i}>
          <span>{String(r.story_title ?? r.resource)}</span>
          <b>
            {String(
              r.payment_status ??
                r.sales ??
                r.expires_at ??
                r.action ??
                "Lifetime",
            )}
          </b>
        </div>
      ))}
    </div>
  );
}
