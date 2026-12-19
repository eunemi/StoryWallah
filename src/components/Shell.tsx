"use client";
import type { Design } from "@/admin/design";
import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag, LibraryBig, Menu, Search, UserRound } from "lucide-react";
import { Dialog } from "./Dialogs";
import { Library } from "./LibraryDialog";
import { useViewer } from "@/account/Viewer";
const info = {
  "Customer Support": "Support contact details haven’t been published yet.",
  Telegram: "The official Telegram link hasn’t been published yet.",
  "Social Channels": "Official social links haven’t been published yet.",
  "Privacy Policy": "The privacy policy hasn’t been published yet.",
  "Terms and Conditions": "Terms and conditions haven’t been published yet.",
  "Refund Policy":
    "Pending orders can be cancelled before starting payment. Free orders have no amount to refund. Full refunds revoke access for that order. Partial refunds retain access. Contact support for billing questions.",
};
type Info = keyof typeof info;
function Brand({ logo }: { logo?: string }) {
  return (
    <Link href="/" className="brand">
      <Image
        src={logo || "/icon.svg"}
        width={42}
        height={40}
        alt=""
        unoptimized
      />
      Story<span>Wallah</span>
    </Link>
  );
}

export function Shell({
  children,
  site,
}: {
  children: ReactNode;
  site: Design;
}) {
  const pathname = usePathname();
  const { signedIn } = useViewer();
  const [panel, setPanel] = useState<Info | "menu" | "library" | null>(null);
  if (pathname === "/admin" || pathname.startsWith("/admin/"))
    return <>{children}</>;
  if (site.maintenance && (pathname === "/" || pathname.startsWith("/stories")))
    return (
      <main className="empty-results">
        <h1>Maintenance in progress</h1>
        <p>{site.announcement || "Please visit again soon."}</p>
      </main>
    );
  const close = () => setPanel(null);
  const inform = (title: Info) => setPanel(title);
  const links = (
    <>
      <Link
        href="/"
        aria-current={pathname === "/" ? "page" : undefined}
        onClick={close}
      >
        Home
      </Link>
      <Link
        href="/stories"
        aria-current={pathname.startsWith("/stories") ? "page" : undefined}
        onClick={close}
      >
        Explore Stories
      </Link>
      <Link href="/#genres" onClick={close}>
        Categories
      </Link>
      <Link href="/#offers" onClick={close}>
        Offers
      </Link>
      {signedIn ? (
        <Link href="/account/library" onClick={close}>
          <LibraryBig size={17} /> My Library
        </Link>
      ) : (
        <button onClick={() => setPanel("library")}>
          <LibraryBig size={17} /> My Library
        </button>
      )}
    </>
  );
  const signIn = (
    <Link
      href={signedIn ? "/account" : "/login"}
      className="btn primary sign-in"
      onClick={close}
    >
      <UserRound size={17} />
      {signedIn ? "Account" : "Sign In"}
    </Link>
  );
  return (
    <div id="home">
      <Link href="#main" className="skip">
        Skip to content
      </Link>
      {site.announcement && (
        <div className="text-center py-2 bg-rose-800">{site.announcement}</div>
      )}
      <header>
        <div className="wrap flex items-center justify-between">
          <Brand logo={site.logo} />
          <nav aria-label="Main">{links}</nav>
          <div className="header-actions">
            <Link
              className="icon-btn"
              href="/stories#search"
              aria-label="Search"
              onClick={() => {
                document.getElementById("search")?.focus();
              }}
            >
              <Search size={22} />
            </Link>
            <Link href="/cart" aria-label="Shopping cart" className="icon-btn">
              <ShoppingBag size={21} />
            </Link>
            {signIn}
            <button
              className="icon-btn menu-btn"
              aria-label="Open menu"
              onClick={() => setPanel("menu")}
            >
              <Menu />
            </button>
          </div>
        </div>
      </header>
      {children}{" "}
      {pathname === "/" && site.promotion && (
        <Image
          src={site.promotion}
          width={1300}
          height={360}
          alt="Promotion"
          className="wrap my-6"
        />
      )}
      {pathname === "/" && site.faq && (
        <details className="wrap my-6">
          <summary>Frequently asked questions</summary>
          <p className="whitespace-pre-line">{site.faq}</p>
        </details>
      )}
      <footer>
        <div className="wrap footer-grid">
          <div>
            <Brand logo={site.logo} />
            <p>{site.footer || "Audio stories for every imagination."}</p>
            <Link href="/account/telegram">Connect Telegram</Link>
          </div>
          <div>
            <h2>Discover</h2>
            {links}
          </div>
          <div>
            <h2>Connect</h2>
            {site.contact && <p>{site.contact}</p>}
            {site.telegram && <a href={site.telegram}>Telegram support</a>}
            {site.social && <a href={site.social}>Follow us</a>}
            <Link href="/#how">How it works</Link>
            {signedIn ? (
              <>
                <Link href="/account/support">Customer Support</Link>
                <Link href="/account/telegram">Telegram</Link>
              </>
            ) : (
              <>
                <button onClick={() => inform("Customer Support")}>
                  Customer Support
                </button>
                <button onClick={() => inform("Telegram")}>Telegram</button>
              </>
            )}
            <button onClick={() => inform("Social Channels")}>
              Social Channels
            </button>
          </div>
          <div>
            <h2>Legal</h2>
            {(
              [
                "Privacy Policy",
                "Terms and Conditions",
                "Refund Policy",
              ] as const
            ).map((t) => (
              <button key={t} onClick={() => inform(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>
      </footer>
      {panel === "menu" && (
        <Dialog title="Menu" close={close}>
          <nav aria-label="Mobile">
            {links}
            {signIn}
          </nav>
        </Dialog>
      )}
      {panel && panel !== "menu" && panel !== "library" && (
        <Dialog title={panel} close={close}>
          <p className="text-zinc-300">{info[panel]}</p>
        </Dialog>
      )}
      {panel === "library" && <Library close={close} />}
    </div>
  );
}
