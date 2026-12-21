import { Countdown } from "./Countdown";
import { CartButton } from "@/frontend/cart/Controls";
import { requestTime } from "@/backend/account/data";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ReceiptText,
  Send,
  Bookmark,
} from "lucide-react";
import { Cards } from "@/frontend/components/Stories";
import { ViewerProvider } from "./Viewer";
import { storiesById } from "@/backend/catalog";
import { wishlist } from "@/backend/account/data";
import {
  status,
  type Access,
  type Connection,
  type Order,
} from "@/shared/account/model";
import { money } from "@/shared/domain/catalog";

const date = (raw: string) =>
  new Date(raw).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const labels = {
  active: "Active",
  scheduled: "Scheduled",
  suspended: "Suspended",
  awaiting_activation: "Awaiting activation",
  expired: "Expired",
  revoked: "Revoked",
  pending_fulfillment: "Pending fulfillment",
};
export const exactDate = (raw: string) =>
  new Date(raw).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "UTC",
  }) + " UTC";
export async function LibraryRows({ rows }: { rows: Access[] }) {
  const now = requestTime();
  if (!rows.length)
    return (
      <div className="account-empty">
        <BookOpen />
        <h2>Your library is empty</h2>
        <p>
          Purchased stories and access dates will appear here after your order
          is confirmed.
        </p>
        <Link className="btn primary" href="/stories">
          Explore Stories <ArrowRight size={17} />
        </Link>
      </div>
    );
  const storyMap = new Map(
    (await storiesById([...new Set(rows.map((r) => r.story_id))])).map((s) => [
      s.id,
      s,
    ]),
  );
  return rows.map((row) => {
    const story = storyMap.get(row.story_id);
    const state = status(row, now);
    return (
      <article className="account-box access-row" key={row.id}>
        {story && (
          <Image
            src={story.media.cover}
            width={108}
            height={135}
            alt={story.media.alt}
          />
        )}
        <div>
          <span className="state">{labels[state]}</span>
          <h2>{row.story_title}</h2>
          <p>
            {row.plan_name} · Episodes {row.first_episode}–{row.last_episode}
          </p>
        </div>
        <dl className="facts">
          <div>
            <dt>Purchased</dt>
            <dd>{exactDate(row.purchased_at)}</dd>
          </div>
          <div>
            <dt>Expires</dt>
            <dd>
              {row.lifetime
                ? "Lifetime"
                : row.expires_at
                  ? exactDate(row.expires_at)
                  : "Pending"}
            </dd>
          </div>
          <div>
            <dt>{state === "scheduled" ? "Starts" : "Time left"}</dt>
            <dd>
              {state === "scheduled" && row.starts_at ? (
                exactDate(row.starts_at)
              ) : state === "active" && (row.expires_at || row.revoke) ? (
                <Countdown
                  now={now}
                  start={Date.parse(row.starts_at || row.purchased_at)}
                  end={Math.min(
                    row.revoke ? Date.parse(row.revoke) : Infinity,
                    row.expires_at ? Date.parse(row.expires_at) : Infinity,
                  )}
                />
              ) : (
                "—"
              )}
            </dd>
          </div>
          {row.membership && (
            <div>
              <dt>Telegram</dt>
              <dd>{row.membership}</dd>
            </div>
          )}
          {row.revoke && (
            <div>
              <dt>Scheduled revocation</dt>
              <dd>{exactDate(row.revoke)}</dd>
            </div>
          )}
        </dl>
        <div className="flex flex-wrap gap-3">
          <Link className="btn outline-btn" href="/account/telegram#channels">
            Telegram access →
          </Link>
          {story &&
            !row.lifetime &&
            !row.renewed &&
            !row.revoke &&
            ["active", "expired"].includes(state) &&
            row.modern && (
              <CartButton
                input={{ op: "renew", renewal: row.id }}
                label="Renew access"
              />
            )}
        </div>
        {row.renewed ? (
          <p className="state">
            Renewal on file · See all plans for the new access period.
          </p>
        ) : (
          row.modern &&
          !row.lifetime &&
          ["active", "expired"].includes(state) &&
          !row.revoke && (
            <p>
              Review episode ranges, renewal prices and discounts in the cart.
            </p>
          )
        )}
      </article>
    );
  });
}
export function Pager({
  page,
  pages,
  href,
}: {
  page: number;
  pages: number;
  href: string;
}) {
  const link = (n: number) =>
    href + (href.includes("?") ? "&" : "?") + "page=" + n;
  if (pages < 2 && page === 1) return null;
  return (
    <nav className="pagination" aria-label="Account pages">
      {page > 1 && (
        <Link href={link(Math.max(1, Math.min(pages, page - 1)))}>
          Previous
        </Link>
      )}
      <span>Page {page}</span>
      {page < pages && <Link href={link(page + 1)}>Next</Link>}
    </nav>
  );
}
export async function Saved({
  limit,
  page = 1,
}: {
  limit?: number;
  page?: number;
}) {
  const saved = await wishlist(page, limit);
  const items = await storiesById(saved.ids);
  if (page > 1 && !items.length)
    return <Pager page={page} pages={saved.pages} href="/account/saved" />;
  if (!items.length)
    return (
      <div className="account-empty">
        <Bookmark />
        <h2>No saved stories yet</h2>
        <p>Use the bookmark on a story to keep it here.</p>
        <Link href="/stories">Browse stories →</Link>
      </div>
    );
  return (
    <ViewerProvider account={saved}>
      <div className="story-grid">
        <Cards items={items} />
      </div>
      {!limit && (
        <Pager page={page} pages={saved.pages} href="/account/saved" />
      )}
    </ViewerProvider>
  );
}
export function ConnectionStatus({
  connection,
}: {
  connection: Connection | null;
}) {
  return (
    <div className="connection">
      <Send size={23} />
      <div>
        <strong>
          {connection ? "Telegram connected" : "Telegram not connected"}
        </strong>
        <p>
          {connection
            ? (connection.display_name || "Telegram account") +
              " · Verified " +
              date(connection.verified_at)
            : "Connect your account for personal channel invitations."}
        </p>
      </div>
    </div>
  );
}
export function OrderList({ items }: { items: Order[] }) {
  if (!items.length)
    return (
      <div className="account-empty">
        <ReceiptText />
        <h2>No orders yet</h2>
        <p>
          Payment and delivery details will appear here after you place an
          order.
        </p>
      </div>
    );
  return items.map((o) => (
    <article key={o.id} className="account-box order-row">
      <h2>{o.story_title}</h2>
      <p>
        {o.plan_name} · {date(o.created_at)}
      </p>
      <p>Order ID {o.id}</p>
      {o.modern && (
        <Link className="text-gold" href={"/orders/" + o.id}>
          Order details →
        </Link>
      )}
      <dl className="facts">
        <div>
          <dt>Amount paid</dt>
          <dd>{money(o.paid_minor, o.currency)}</dd>
        </div>
        <div>
          <dt>Payment</dt>
          <dd>{o.payment_status.replaceAll("_", " ")}</dd>
        </div>
        <div>
          <dt>Fulfillment</dt>
          <dd>{o.fulfillment_status}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-4 items-center">
        {o.modern && o.paid_minor > 0 && (
          <Link className="btn outline-btn" href={"/orders/" + o.id}>
            View receipt
          </Link>
        )}
        <Link href="/account/support">Get support</Link>
      </div>
    </article>
  ));
}
