import { requestTime } from "@/account/data";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ReceiptText,
  Send,
  Bookmark,
} from "lucide-react";
import { Cards } from "@/components/Stories";
import { storyMap, wishlist } from "./data";
import { status, type Access, type Connection, type Order } from "./model";
import { rupees, storyPath } from "@/domain/catalog";

const date = (raw: string) =>
  new Date(raw).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const labels = {
  active: "Active",
  awaiting_activation: "Awaiting activation",
  expired: "Expired",
  revoked: "Revoked",
  pending_fulfillment: "Pending fulfillment",
};
function remaining(row: Access, now: number) {
  if (status(row, now) !== "active" || !row.expires_at) return "—";
  const minutes = Math.ceil((Date.parse(row.expires_at) - now) / 60000);
  if (minutes <= 60) return minutes + " min";
  if (minutes <= 1440) return Math.ceil(minutes / 60) + " hr";
  return Math.ceil(minutes / 1440) + " days";
}
export function LibraryRows({ rows }: { rows: Access[] }) {
  const now = requestTime();
  if (!rows.length)
    return (
      <div className="account-empty">
        <BookOpen />
        <h2>Your library is empty</h2>
        <p>
          Purchased stories and access dates will appear here when checkout
          launches.
        </p>
        <Link className="btn primary" href="/stories">
          Explore Stories <ArrowRight size={17} />
        </Link>
      </div>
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
            <dd>{date(row.purchased_at)}</dd>
          </div>
          <div>
            <dt>Expires</dt>
            <dd>{row.expires_at ? date(row.expires_at) : "Pending"}</dd>
          </div>
          <div>
            <dt>Time left</dt>
            <dd>{remaining(row, now)}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-3">
          <button className="btn outline-btn" disabled>
            Open Telegram
          </button>
          {story ? (
            <Link
              className="btn outline-btn"
              href={storyPath(story) + "#plans-title"}
            >
              Renew access
            </Link>
          ) : (
            <button className="btn outline-btn" disabled>
              Renew access
            </button>
          )}
        </div>
        <p>Channel access is unavailable. Renewal opens sample plans only.</p>
      </article>
    );
  });
}
export async function Saved({ limit }: { limit?: number }) {
  const saved = await wishlist();
  if (!saved || saved.failed) throw Error("Saved stories unavailable");
  const items = saved.ids
    .flatMap((id) => storyMap.get(id) ?? [])
    .slice(0, limit);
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
    <div className="story-grid">
      <Cards items={items} />
    </div>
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
            : "Account linking will be available in Phase 09."}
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
      <dl className="facts">
        <div>
          <dt>Amount paid</dt>
          <dd>{rupees(o.paid_paise)}</dd>
        </div>
        <div>
          <dt>Payment</dt>
          <dd>{o.payment_status}</dd>
        </div>
        <div>
          <dt>Fulfillment</dt>
          <dd>{o.fulfillment_status}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-4 items-center">
        <button className="btn outline-btn" disabled>
          Receipt unavailable
        </button>
        <Link href="/account/support">Get support</Link>
      </div>
    </article>
  ));
}
