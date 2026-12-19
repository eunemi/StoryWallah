import Link from "next/link";
import { requireAccount } from "@/auth/server";
export default async function Support() {
  await requireAccount("/account/support");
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
        <p>Direct support contact details haven’t been published yet.</p>
      </section>
    </>
  );
}
