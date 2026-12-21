"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import {
  LayoutDashboard,
  Bookmark,
  LibraryBig,
  ReceiptText,
  Send,
  Settings,
  Headphones,
  ShieldCheck,
  LogOut,
  Menu,
  ChevronDown,
  Bell,
} from "lucide-react";
import { useState } from "react";
import { logout } from "@/backend/auth/actions";
const pages = [
  { name: "Overview", path: "/account", icon: LayoutDashboard },
  { name: "My Library", path: "/account/library", icon: LibraryBig },
  { name: "Saved stories", path: "/account/saved", icon: Bookmark },
  { name: "Purchase history", path: "/account/orders", icon: ReceiptText },
  { name: "Telegram", path: "/account/telegram", icon: Send },
  { name: "Notifications", path: "/account/notifications", icon: Bell },
  { name: "Settings", path: "/account/settings", icon: Settings },
  { name: "Customer support", path: "/account/support", icon: Headphones },
];
function Leave() {
  const { pending } = useFormStatus();
  return (
    <button className="sign-out" disabled={pending}>
      <LogOut size={18} />
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
export function SignOut() {
  return (
    <form action={logout}>
      <Leave />
    </form>
  );
}
export function AccountNav({ staff }: { staff: boolean }) {
  const path = usePathname();
  const [open, toggle] = useState(false);
  return (
    <>
      <button
        aria-controls="account-nav"
        aria-expanded={open}
        className="account-menu"
        onClick={() => toggle(!open)}
      >
        <Menu size={19} />
        Account menu
        <ChevronDown size={18} />
      </button>
      <div id="account-nav" className={open ? "expanded" : ""}>
        <nav aria-label="Account">
          {pages.map(({ name, path: href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={() => toggle(false)}
              aria-current={path === href ? "page" : undefined}
            >
              <Icon size={18} />
              {name}
            </Link>
          ))}
          {staff && (
            <Link href="/admin" prefetch={false}>
              <ShieldCheck size={18} />
              Admin portal
            </Link>
          )}
        </nav>
        <SignOut />
      </div>
    </>
  );
}
