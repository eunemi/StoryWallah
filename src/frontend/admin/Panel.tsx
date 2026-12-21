"use client";
import { Package } from "./Package";
import { LibraryTools, AssetGrid, AssetEditor } from "@/frontend/media/Library";
import { StoryAssets } from "@/frontend/media/StoryMedia";
import { FilePreview } from "@/frontend/media/Upload";
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { lookup } from "@/backend/admin/actions";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Library,
  Tags,
  Layers,
  ImageIcon,
  Users,
  KeyRound,
  ShoppingBag,
  CreditCard,
  Send,
  Shield,
  Settings,
  ChartColumn,
  History,
  Palette,
  Ticket,
  UserCheck,
  Clock,
  Boxes,
  Menu,
  Sun,
  Moon,
  Bell,
  Search,
  Plus,
  ArrowDownToLine,
  ChevronRight,
  X,
  PanelLeft,
  Store,
  LogOut,
} from "lucide-react";
import {
  groups,
  permissions,
  title,
  route,
  fields,
  editable,
  createSections,
  filters,
  choices,
  toggles,
  numeric,
  dates,
  defaults,
  caption,
  columns,
  type Row,
} from "@/shared/admin/schema";
import { ChannelControls } from "@/frontend/telegram/Controls";
import { PaymentAdmin } from "@/frontend/payments/Admin";
import { save, exportRows } from "@/backend/admin/actions";
import type { Query } from "@/backend/admin/server";
import { logoutStaff } from "@/backend/auth/actions";
import { Dialog } from "@/frontend/components/Dialogs";
import Papa from "papaparse";

const icons = [
  LayoutDashboard,
  ChartColumn,
  History,
  Library,
  Tags,
  Layers,
  ImageIcon,
  Users,
  KeyRound,
  ShoppingBag,
  CreditCard,
  Ticket,
  Boxes,
  Send,
  UserCheck,
  Clock,
  Ticket,
  Palette,
  Layers,
  Shield,
  Settings,
  Send,
  Clock,
];
const iconMap = Object.fromEntries(
  Object.values(groups)
    .flat()
    .map((v, i) => [v, icons[i]]),
);
export function Panel({
  section,
  role,
  children,
  alerts,
}: {
  section: string;
  role: string;
  children: ReactNode;
  alerts: string[];
}) {
  const [small, collapse] = useState(false),
    [light, theme] = useState(false),
    [show, notify] = useState(false);
  const allowed = permissions[role];
  return (
    <div
      className={"desk " + (small ? "compact " : "") + (light ? "bright" : "")}
    >
      <div className="deskbar">
        <Link className="mark" href="/admin" aria-label="StoryWallah Admin">
          <span>
            <Image src="/icon.svg" alt="" width={26} height={24} unoptimized />
          </span>
          Story<b>Wallah</b>
        </Link>
        {Object.entries(groups).map(
          ([group, names]) =>
            names.some((s) => allowed.includes(s)) && (
              <div key={group}>
                <small>{group}</small>
                {names
                  .filter((s) => allowed.includes(s))
                  .map((s) => {
                    const Icon = iconMap[s] ?? Layers;
                    return (
                      <Link
                        key={s}
                        href={route(s)}
                        aria-current={s === section ? "page" : undefined}
                        title={title(s)}
                        aria-label={title(s)}
                        onClick={() => {
                          if (innerWidth <= 900) collapse(false);
                        }}
                      >
                        <Icon />
                        {title(s)}
                      </Link>
                    );
                  })}
              </div>
            ),
        )}
        <Link href="/" aria-label="Storefront" title="Storefront">
          <Store />
          Storefront
        </Link>
        <form action={logoutStaff.bind(null, "/admin")}>
          <button aria-label="Sign out" title="Sign out">
            <LogOut /> Sign out
          </button>
        </form>
      </div>
      {small && (
        <button
          className="shade"
          onClick={() => collapse(false)}
          aria-label="Close menu"
        />
      )}
      <div className="work">
        <div className="topline">
          <button
            onClick={() => collapse(!small)}
            aria-label="Toggle navigation"
          >
            {small ? <Menu /> : <PanelLeft />}
          </button>
          <Global allowed={allowed} section={section} />
          <button aria-label="Toggle theme" onClick={() => theme(!light)}>
            {light ? <Moon /> : <Sun />}
          </button>
          <button aria-label="Notifications" onClick={() => notify(true)}>
            <Bell />
          </button>
          <b>{title(role)}</b>
        </div>
        <main id="main" className="workspace">
          <div className="crumb">
            <Link href="/admin">Admin</Link>
            <ChevronRight />
            {title(section)}
          </div>
          <h1>{title(section)}</h1>
          {children}
        </main>
      </div>
      {show && (
        <Dialog title="Notifications" close={() => notify(false)}>
          {alerts.length ? (
            alerts.map((t) => <p key={t}>{t}</p>)
          ) : (
            <p>No pending alerts.</p>
          )}
        </Dialog>
      )}
    </div>
  );
}
function Global({ allowed, section }: { allowed: string[]; section: string }) {
  const searchable = allowed.filter(
    (k) =>
      ![
        "overview",
        "appearance",
        "settings",
        "automation",
        "notifications",
      ].includes(k),
  );
  const [key, set] = useState(
    searchable.includes(section)
      ? section
      : searchable.includes("stories")
        ? "stories"
        : searchable[0],
  );
  return (
    <form className="find" action={route(key)}>
      <Search />
      <input
        name="q"
        placeholder="Search workspace"
        aria-label="Global search"
      />
      <select
        aria-label="Search in"
        value={key}
        onChange={(e) => set(e.target.value)}
      >
        {searchable.map((k) => (
          <option key={k} value={k}>
            {title(k)}
          </option>
        ))}
      </select>
    </form>
  );
}
function display(v: unknown) {
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return v == null
    ? "—"
    : String(v).replace(/T(\d\d:\d\d):\d\d.*[+]00:00/, " $1 UTC");
}
export function Records({
  section: s,
  role,
  rows,
  params,
  assets = [],
  channels = [],
}: {
  section: string;
  role: string;
  rows: Row[];
  params: Query;
  assets?: string[];
  channels?: string[];
}) {
  const [grid, toggle] = useState(true);
  const [current, edit] = useState<Row | null>(null),
    [message, set] = useState(""),
    [error, fail] = useState(""),
    [busy, start] = useTransition(),
    [selected, select] = useState<string[]>([]);
  const router = useRouter(),
    can = editable(s, role),
    design = ["appearance", "settings"].includes(s),
    page = Number(params.page) || 1;
  const keys = (columns[s] ?? "id").split(" ");
  const open = (r: Row) => {
    edit(r);
    fail("");
    set("");
  };
  const close = () => {
    edit(null);
    fail("");
  };
  const submit = (records: Row[], action = "save") =>
    start(async () => {
      let count = 0;
      try {
        for (const row of records) {
          const result = await save(s, row, action);
          if (result.error) {
            fail((count ? count + " saved. " : "") + result.error);
            return;
          }
          count++;
        }
        close();
        set(count + " saved successfully.");
        select([]);
      } catch {
        fail("Could not save changes. Check your connection.");
      } finally {
        router.refresh();
      }
    });
  const href = (n: number) =>
    route(s) + "?" + new URLSearchParams({ ...params, page: String(n) });
  const draft =
    rows.find((r) => r.id === "draft") ?? rows.find((r) => r.id === "design");
  if (design)
    return (
      <>
        <p className="hint">
          Storefront configuration ·{" "}
          {rows.some((r) => r.id === "design")
            ? "Published version available"
            : "Using original design"}
        </p>
        <button
          className="hot"
          onClick={() => open((draft?.value ?? {}) as unknown as Row)}
        >
          Edit draft
        </button>
        {message && <p role="status">{message}</p>}
        {current && (
          <Editor
            {...{
              s,
              role,
              current,
              edit,
              close,
              error,
              busy,
              submit,
              assets,
              channels,
            }}
          />
        )}
      </>
    );
  return (
    <>
      {s === "telegram" && (
        <p className="hint">
          Channel contents are fixed after creation. Use Plans to assign
          verified ranges. Save a private channel, reopen it, then verify and
          enable it. The bot needs invitation and member restriction rights.
        </p>
      )}
      {s === "media" && (
        <LibraryTools
          role={role}
          grid={grid}
          toggle={() => toggle(!grid)}
          rows={rows}
        />
      )}
      {["customers", "access"].includes(s) && (
        <p className="hint">
          Channel updates are processed in the delivery queue.
        </p>
      )}
      {s === "analytics" && <h3>Sales by story and plan · all time</h3>}
      <div className="actions">
        <form className="actions" action={route(s)}>
          <input
            aria-label="Filter records"
            placeholder={
              s === "stories"
                ? "Title, ID, author or narrator…"
                : "Search records…"
            }
            title={
              s === "stories"
                ? "Use all: before your search to include all record details"
                : undefined
            }
            name="q"
            defaultValue={params.q}
          />
          {filters[s] && (
            <select
              aria-label="Filter status"
              name="status"
              defaultValue={params.status}
            >
              <option value="">All {s === "media" ? "types" : "states"}</option>
              {filters[s].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          )}
          {["orders", "payments", "activity", "media"].includes(s) && (
            <>
              <input
                aria-label="From date"
                type="date"
                name="from"
                defaultValue={params.from}
              />
              <input
                aria-label="Through date"
                type="date"
                name="to"
                defaultValue={params.to}
              />
            </>
          )}
          <button>Filter</button>
        </form>
        <button
          disabled={busy}
          onClick={() =>
            start(async () => {
              try {
                const csv = await exportRows(s, params);
                if (!csv) {
                  set("No records to export.");
                  return;
                }
                const el = document.createElement("a");
                el.download = s + ".csv";
                el.href = URL.createObjectURL(
                  new Blob([csv], { type: "text/csv" }),
                );
                el.click();
                setTimeout(() => URL.revokeObjectURL(el.href), 2000);
                set("Exported up to 1,000 matching records.");
              } catch {
                fail("Export unavailable.");
              }
            })
          }
        >
          <ArrowDownToLine />
          CSV
        </button>
        {s === "stories" && (
          <label className="pick">
            Import CSV
            <input
              type="file"
              accept=".csv"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                e.target.value = "";
                if (file.size > 1000000) return fail("Use a CSV under 1 MB.");
                const parsed = Papa.parse<Row>(await file.text(), {
                  header: true,
                  skipEmptyLines: true,
                });
                if (
                  parsed.errors.length ||
                  !parsed.data.length ||
                  parsed.data.length > 100
                )
                  return fail("Use a valid CSV with 1–100 records.");
                if (
                  confirm(
                    "Import " +
                      parsed.data.length +
                      " stories? Matching IDs update existing records.",
                  )
                )
                  submit(parsed.data);
              }}
            />
          </label>
        )}
        {can && createSections.includes(s) && (
          <button className="hot" onClick={() => open({})}>
            <Plus />
            New{" "}
            {
              (
                {
                  stories: "story",
                  plans: "plan",
                  media: "legacy path",
                  categories: "category",
                  offers: "coupon",
                  bundles: "bundle",
                  telegram: "channel",
                } as Record<string, string>
              )[s]
            }
          </button>
        )}
      </div>
      {selected.length > 0 && (
        <div className="actions">
          {selected.length} selected{" "}
          {(s === "media" ? ["delete"] : filters.stories).map((v) => (
            <button
              key={v}
              disabled={busy}
              onClick={() =>
                (s !== "media" ||
                  confirm(
                    "Delete selected unused files? Referenced files are protected.",
                  )) &&
                submit(
                  selected.map((id) => ({ id })),
                  v,
                )
              }
            >
              {s === "media" ? "Delete selected" : "Set " + v}
            </button>
          ))}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {error && !current && <p role="alert">{error}</p>}
      {rows.length && s === "media" && grid ? (
        <AssetGrid {...{ rows, selected, select, open }} />
      ) : rows.length ? (
        <div className="sheet">
          <table aria-label={title(s)}>
            <thead>
              <tr>
                {["stories", "media"].includes(s) && <th>Select</th>}
                {keys.map((k) => (
                  <th key={k}>{title(k)}</th>
                ))}
                <th>Record</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 20).map((r, i) => (
                <tr key={i}>
                  {["stories", "media"].includes(s) && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={"Select " + (r.title || r.name)}
                        checked={selected.includes(String(r.id))}
                        onChange={(e) =>
                          select(
                            e.target.checked
                              ? [...selected, String(r.id)]
                              : selected.filter((k) => k !== r.id),
                          )
                        }
                      />
                    </td>
                  )}
                  {keys.map((k) => (
                    <td key={k} data-label={title(k)}>
                      <span
                        className={
                          [
                            "status",
                            "visibility",
                            "state",
                            "payment_status",
                            "active",
                          ].includes(k)
                            ? "pill"
                            : ""
                        }
                      >
                        {display(r[k])}
                      </span>
                    </td>
                  ))}
                  <td>
                    <button onClick={() => open(r)}>
                      {can ? "Manage" : "Details"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="blank">
          <Layers />
          <strong>No matching records</strong>
          <span>Try another filter or check back later.</span>
        </div>
      )}
      <div className="actions">
        {page > 1 && <Link href={href(page - 1)}>Previous</Link>} Page {page}{" "}
        {rows.length > 20 && <Link href={href(page + 1)}>Next</Link>}
      </div>
      {current && (
        <Editor
          {...{
            s,
            role,
            current,
            edit,
            close,
            error,
            busy,
            submit,
            assets,
            channels,
          }}
        />
      )}
    </>
  );
}
function Editor({
  s,
  role,
  current: r,
  edit,
  close,
  error,
  busy,
  submit,
  assets,
  channels,
}: {
  s: string;
  role: string;
  current: Row;
  edit: (x: Row) => void;
  close: () => void;
  error: string;
  busy: boolean;
  submit: (r: Row[], a?: string) => void;
  assets: string[];
  channels: string[];
}) {
  const can = editable(s, role) && !(s === "staff" && r.role === "owner");
  const special = (
    {
      customers: ["grant", "suspend", "restore"],
      access: r.managed
        ? ["extend", "deadline", "schedule", "verify", "revoke", "restore"]
        : ["extend", "revoke"],
      appearance: ["draft", "publish"],
      settings: ["draft", "publish"],
    } as Record<string, string[]>
  )[s] ?? ["save"];
  const keys = (fields[s] ?? "")
    .split(" ")
    .filter((k) => k && !(k === "channels" && role === "finance"));
  const value = (k: string) =>
    r[k] ??
    (r.id && k !== "days" ? "" : (defaults[k] ?? choices(s, k)?.[0] ?? ""));
  const act = (action: string) => {
    if (
      [
        "delete",
        "suspend",
        "revoke",
        "publish",
        "grant",
        "restore",
        "extend",
        "schedule",
        "deadline",
        "verify",
        "archived",
        "published",
      ].includes(action) &&
      !confirm("Confirm " + action + "?")
    )
      return;
    const data: Row = { ...r };
    keys.forEach(
      (k) => (data[k] = toggles.includes(k) ? !!value(k) : value(k)),
    );
    if (
      s === "stories" &&
      ["published", "draft", "archived"].includes(action)
    ) {
      submit([{ ...data, visibility: action }]);
      return;
    }
    submit([data], action);
  };
  return (
    <Dialog title={title(s)} close={close} wide>
      <div className="editor">
        {r.id && (
          <details
            open={
              !can ||
              ["customers", "access", "tickets", "staff", "telegram"].includes(
                s,
              )
            }
          >
            <summary>Record details</summary>
            {Object.entries(r).map(([k, v]) => (
              <p key={k}>
                <strong>{title(k)}</strong> {display(v)}
              </p>
            ))}
          </details>
        )}
        {s === "access" && r.managed && can && (
          <p>
            Extend adds days. Deadline sets the expiry, Schedule sets a
            revocation, and Restore reactivates until the selected UTC time.
            Verify queues a Telegram check. Revoke ends access immediately.
          </p>
        )}
        {s === "customers" && can && (
          <p>
            Grant uses the selected plan and number of days. Only verified
            channel mappings include Telegram delivery.
          </p>
        )}
        {s === "customers" && (
          <Link href={"/admin/orders?q=" + r.id}>Purchase history →</Link>
        )}
        {s === "media" && r.id && (
          <AssetEditor
            row={r}
            replace={(replacement) =>
              submit([{ id: r.id, replacement }], "replace")
            }
          />
        )}
        {s === "media" && r.path && (
          <button onClick={() => navigator.clipboard.writeText(String(r.path))}>
            Copy media path
          </button>
        )}
        {s === "telegram" && r.id && <ChannelControls id={String(r.id)} />}
        {s === "payments" && r.mode && (
          <PaymentAdmin key={String(r.id)} row={r} />
        )}
        {s === "orders" && role !== "support" && (
          <Link href={"/admin/payments?q=" + r.id}>View payments →</Link>
        )}
        {can && (
          <>
            {s === "bundles" && (
              <Package
                currency={String(value("currency"))}
                select={(plans) => edit({ ...r, plans })}
              />
            )}
            <Picker
              keys={keys}
              role={role}
              choose={(k, v) =>
                edit({
                  ...r,
                  [k]: ["channels", "genres", "audio", "plans"].includes(k)
                    ? [
                        ...new Set([
                          ...String(value(k)).split(",").filter(Boolean),
                          v,
                        ]),
                      ].join(",")
                    : v,
                })
              }
            />
            <div className="editgrid">
              {keys.map((k) => {
                if (
                  k === "track_info" ||
                  (s === "media" && r.id && ["path", "kind"].includes(k))
                )
                  return null;
                const opts = choices(s, k),
                  v = value(k);
                const change = (x: string | boolean) => edit({ ...r, [k]: x });
                return (
                  <label key={k}>
                    {caption[k] ?? title(k)}
                    {opts ? (
                      <select
                        value={String(v)}
                        onChange={(e) => change(e.target.value)}
                      >
                        {opts.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    ) : toggles.includes(k) ? (
                      <input
                        type="checkbox"
                        checked={!!v}
                        onChange={(e) => change(e.target.checked)}
                      />
                    ) : [
                        "description",
                        "response",
                        "faq",
                        "seo_description",
                      ].includes(k) ? (
                      <textarea
                        value={String(v)}
                        onChange={(e) => change(e.target.value)}
                      />
                    ) : (
                      <input
                        list={
                          [
                            "cover",
                            "banner",
                            "artwork",
                            "hero",
                            "promotion",
                            "trailer",
                            "audio",
                            "favicon",
                            "logo",
                          ].includes(k)
                            ? "assets"
                            : k === "channels"
                              ? "channels"
                              : undefined
                        }
                        type={
                          dates.includes(k)
                            ? "datetime-local"
                            : numeric.includes(k)
                              ? "number"
                              : "text"
                        }
                        value={
                          dates.includes(k) ? String(v).slice(0, 16) : String(v)
                        }
                        onChange={(e) => change(e.target.value)}
                      />
                    )}
                  </label>
                );
              })}
            </div>
            {s === "stories" && <StoryAssets row={r} edit={edit} />}
            <datalist id="assets">
              {assets.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </datalist>
            <datalist id="channels">
              {channels.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </datalist>
            {["stories", "plans", "settings", "appearance"].includes(s) && (
              <div className="sample">
                <small>Live preview</small>
                {[r.logo, r.hero, r.cover, r.banner, r.promotion].map((v, i) =>
                  typeof v === "string" && v.startsWith("/art/uploads/") ? (
                    <FilePreview key={i} path={v} />
                  ) : typeof v === "string" &&
                    /^\/art\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|avif|webp)$/.test(
                      v,
                    ) ? (
                    <Image
                      key={i}
                      width={240}
                      height={140}
                      alt=""
                      src={v}
                      className="rounded-xl my-3"
                    />
                  ) : null,
                )}
                {r.maintenance && <p>Maintenance in progress</p>}
                <strong>
                  {String(r.name || r.title || r.announcement || "StoryWallah")}
                </strong>
                {s === "plans" ? (
                  <p>
                    {String(value("currency"))}{" "}
                    {(Number(r.selling_minor || 0) / 100).toFixed(2)} ·{" "}
                    {value("duration_unit") === "lifetime"
                      ? "Lifetime"
                      : String(value("duration_count")) +
                        " " +
                        value("duration_unit") +
                        "(s)"}{" "}
                    · Episodes {value("first_episode")}–{value("last_episode")}
                  </p>
                ) : null}
                <p>{r.short_description || r.description || r.footer}</p>
              </div>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              {special.map((a) => (
                <button
                  key={a}
                  className="hot"
                  disabled={busy}
                  onClick={() => act(a)}
                >
                  {busy ? "Saving…" : title(a)}
                </button>
              ))}
              {s === "stories" &&
                r.id &&
                ["duplicate", "draft", "published", "archived"].map((a) => (
                  <button key={a} disabled={busy} onClick={() => act(a)}>
                    {a === "draft"
                      ? "Move to draft"
                      : a === "published"
                        ? "Publish"
                        : a === "archived"
                          ? "Archive"
                          : title(a)}
                  </button>
                ))}
              {s === "media" && r.id && (
                <button
                  disabled={busy || !!r.uses}
                  onClick={() => act("delete")}
                >
                  Delete
                </button>
              )}
              <button onClick={close}>
                <X />
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

function Picker({
  keys,
  role,
  choose,
}: {
  keys: string[];
  role: string;
  choose: (key: string, value: string) => void;
}) {
  const sources: Record<string, string> = {
    story_id: "stories",
    genres: "categories",
    cover: "media",
    banner: "media",
    thumbnail: "media",
    trailer: "media",
    audio: "media",
    artwork: "media",
    plan_id: "plans",
    plans: "plans",
    channels: "telegram",
    logo: "media",
    hero: "media",
    favicon: "media",
    promotion: "media",
  };
  const available = keys.filter((k) => permissions[role].includes(sources[k]));
  const [field, setField] = useState(available[0]),
    [term, setTerm] = useState(""),
    [results, setResults] = useState<{ value: string; label: string }[] | null>(
      null,
    ),
    [busy, start] = useTransition();
  if (!field) return null;
  return (
    <details>
      <summary>Find a linked record or asset</summary>
      <div className="actions">
        <select
          aria-label="Link to field"
          value={field}
          onChange={(e) => {
            setField(e.target.value);
            setResults(null);
          }}
          disabled={busy}
        >
          {available.map((k) => (
            <option key={k} value={k}>
              {title(k)}
            </option>
          ))}
        </select>
        <input
          placeholder="Name or ID"
          aria-label="Find linked record"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <button
          disabled={busy}
          onClick={() =>
            start(async () => setResults(await lookup(sources[field], term)))
          }
        >
          Find
        </button>
      </div>
      {results?.map((x) => (
        <button
          key={x.value}
          onClick={() => {
            choose(field, x.value);
            setResults(null);
          }}
        >
          {x.label} · {x.value}
        </button>
      ))}
      {results?.length === 0 && <p>No matches</p>}
    </details>
  );
}
