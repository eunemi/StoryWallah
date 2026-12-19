import { requestTime } from "@/account/data";
import Link from "next/link";
import Image from "next/image";
import { LibraryBig, Clock3, ReceiptText, ChevronRight } from "lucide-react";
import { profile, subscriptions, orders, telegram } from "@/account/data";
import { status } from "@/account/model";
import { Saved, ConnectionStatus } from "@/account/Sections";
import { requireAccount } from "@/auth/server";

export default async function Overview() {
  await requireAccount();
  const [user, access, purchases, connection] = await Promise.all([
    profile(),
    subscriptions(),
    orders(),
    telegram(),
  ]);
  const time = requestTime();
  const stats = [
    {
      label: "Active stories",
      value: access.filter((a) => status(a, time) === "active").length,
      href: "/account/library?view=active",
      icon: LibraryBig,
    },
    {
      label: "Expired access",
      value: access.filter((a) => status(a, time) === "expired").length,
      href: "/account/library?view=expired",
      icon: Clock3,
    },
    {
      label: "Orders",
      value: purchases.length,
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
