import Link from "next/link";
import { requireAccount } from "@/auth/server";
import { Ticket } from "@/account/Ticket";
import { design } from "@/admin/design";
import { dbCheck } from "@/backend/database";
import { exactDate } from "@/account/Sections";
export default async function Support() {
  const { client, id } = await requireAccount("/account/support");
  const { contact } = await design();
  const { data, error } = await client
    .from("support_tickets")
    .select("id,subject,body,status,response,created_at")
    .eq("user_id", id)
    .order("created_at", { ascending: false })
    .limit(20);
  dbCheck(error, "support requests");
  return (
    <>
      <h1>Customer support</h1>
      <section className="account-box">
        <h2>Account help</h2>
        <p>
          Manage your preferences or request a password reset in{" "}
          <Link href="/account/settings">Settings</Link>.
        </p>
        <p>
          Find bookmarks in <Link href="/account/saved">Saved stories</Link>.
          Purchases will appear separately in{" "}
          <Link href="/account/library">My Library</Link>.
        </p>
      </section>
      <section className="account-box">
        <h2>Orders and access</h2>
        <p>
          Check <Link href="/account/orders">Purchase history</Link> for payment
          and fulfillment status. Manage private invitations in{" "}
          <Link href="/account/telegram">Telegram</Link>.
        </p>
        {contact && <p>{contact}</p>}
      </section>
      <Ticket />
      {data?.length ? (
        <section className="account-box ticket-list">
          <h2>Recent requests</h2>
          {data.map((row) => (
            <details key={row.id}>
              <summary>
                {row.subject} · {row.status.replaceAll("_", " ")}
              </summary>
              <small>{exactDate(row.created_at)}</small>
              <p>{row.body}</p>
              {row.response && (
                <p>
                  <strong>Support reply</strong>
                  <br />
                  {row.response}
                </p>
              )}
            </details>
          ))}
        </section>
      ) : null}
    </>
  );
}
