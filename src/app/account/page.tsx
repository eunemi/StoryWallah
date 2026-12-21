import Link from "next/link";
import Image from "next/image";
import { LibraryBig, Clock3, ReceiptText, ChevronRight } from "lucide-react";
import { profile, accountTotals, telegram } from "@/backend/account/data";
import { Saved, ConnectionStatus } from "@/frontend/account/Sections";
import { requireAccount } from "@/backend/auth/server";

export default async function Overview() {
  await requireAccount();
  const [user, totals, connection] = await Promise.all([
    profile(),
    accountTotals(),
    telegram(),
  ]);

  const stats = [
    {
      label: "Active stories",
      value: totals.active,
      href: "/account/library?view=active",
      icon: LibraryBig,
    },
    {
      label: "Expired access",
      value: totals.expired,
      href: "/account/library?view=expired",
      icon: Clock3,
    },
    {
      label: "Orders",
      value: totals.purchases,
      href: "/account/orders",
      icon: ReceiptText,
    },
  ];
  return (
    <>
      <section className="welcome">
        <Image
          alt=""
          src="/art/garud-wide.webp"
          fill
          sizes="(max-width:800px) 100vw, 72vw"
          preload
        />
        <div>
          <h1>Welcome, {user.display_name}</h1>
          <p>Your stories and listening plans, in one place.</p>
          <Link className="btn primary" href="/account/library">
            My Library <ChevronRight size={17} />
          </Link>
        </div>
      </section>
      <div className="stat-grid">
        {stats.map(({ label, value, href, icon: Icon }) => (
          <Link href={href} key={label}>
            <Icon />
            <strong>{value}</strong>
            <span>{label}</span>
          </Link>
        ))}
      </div>
      <div className="account-box connection-box">
        <ConnectionStatus connection={connection} />
        <Link href="/account/telegram">
          Manage <ChevronRight size={16} />
        </Link>
      </div>
      <div className="section-top">
        <h2>Saved stories</h2>
        <Link href="/account/saved">View all</Link>
      </div>
      <Saved limit={4} />
    </>
  );
}
