import { AccountNav } from "@/frontend/account/Nav";
import { Avatar } from "@/frontend/account/Avatar";
import { profile } from "@/backend/account/data";
import { requireAccount } from "@/backend/auth/server";
export const metadata = {
  title: "My account | StoryWallah",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { email, role } = await requireAccount();
  const user = await profile();
  return (
    <main id="main" className="account wrap">
      <aside className="account-aside">
        <div className="identity">
          <Avatar {...user} />
          <div>
            <strong>{user.display_name}</strong>
            <p>{email}</p>
          </div>
        </div>
        <AccountNav staff={role !== "customer"} />
      </aside>
      <div className="account-content">{children}</div>
    </main>
  );
}
