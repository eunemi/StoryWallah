import { requireAccount } from "@/auth/server";
import { dbCheck } from "@/backend/database";
import { pageNumber } from "@/account/data";
import { Pager, exactDate } from "@/account/Sections";
import { revalidatePath } from "next/cache";
import Link from "next/link";
const path = "/account/notifications";
async function mark(id: string) {
  "use server";
  const { client } = await requireAccount(path);
  const { error } = await client.rpc("lifecycle_account", {
    op: "read",
    d: { id },
  });
  dbCheck(error, "mark read");
  revalidatePath(path);
}
export default async function Inbox({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { client } = await requireAccount(path);
  const page = pageNumber((await searchParams).page);
  const { data, error } = await client.rpc("lifecycle_account", {
    op: "inbox",
    d: { offset: (page - 1) * 20 },
  });
  dbCheck(error, "notifications");
  const items = data as Array<{
    id: string;
    sent_at: string;
    read_at: string | null;
    body: string;
  }>;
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
            <form action={mark.bind(null, i.id)}>
              <button className="state">Mark as read</button>
            </form>
          )}
        </article>
      ))}
      <Pager page={page} pages={page + Number(items.length > 20)} href={path} />
    </>
  );
}
