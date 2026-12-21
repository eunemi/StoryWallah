import Link from "next/link";
import { requireAccount } from "@/backend/auth/server";
import { profile } from "@/backend/account/data";
import { SignOut } from "@/frontend/account/Nav";
import { Settings } from "@/frontend/account/Settings";
export default async function AccountSettings({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { email } = await requireAccount("/account/settings");
  const user = await profile();
  return (
    <>
      <h1>Account settings</h1>
      {(await searchParams).error === "logout" && (
        <p role="alert">Sign out failed. Please try again.</p>
      )}
      <Settings user={user} email={email} />
      <div className="account-box">
        <h2>Security and connections</h2>
        <p>
          <Link href="/forgot-password?next=%2Faccount%2Fsettings">
            Reset password by email
          </Link>
        </p>
        <p>
          <Link href="/account/telegram">Manage Telegram connection</Link>
        </p>
        <SignOut />
      </div>
    </>
  );
}
