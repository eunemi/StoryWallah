import { markNotification } from "@/backend/account/actions";
import { inbox, pageNumber } from "@/backend/account/data";
import { Pager, exactDate } from "@/frontend/account/Sections";
import Link from "next/link";
const path = "/account/notifications";
export default async function Inbox({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const page = pageNumber((await searchParams).page);
  const items = await inbox(page);
  return (
    <>
      <h1>Notifications</h1>
      <Link className="state" href="/account/settings">
        Manage preferences →
      </Link>
      {!items.length && (
        <p className="account-box">No notifications here yet.</p>
      )}
      {items.slice(0, 20).map((i) => (
        <article key={i.id} className="account-box inbox-note">
          <time dateTime={i.sent_at}>{exactDate(i.sent_at)}</time>
          <p>{i.body}</p>
          {!i.read_at && (
            <form action={markNotification.bind(null, i.id)}>
              <button className="state">Mark as read</button>
            </form>
          )}
        </article>
      ))}
      <Pager page={page} pages={page + Number(items.length > 20)} href={path} />
    </>
  );
}
