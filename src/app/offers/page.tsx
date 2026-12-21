import { shopOffers } from "@/backend/offers";
import Link from "next/link";
import { money } from "@/shared/domain/catalog";
import { CartButton } from "@/frontend/cart/Controls";
import { lengthLabel } from "@/shared/cart/model";
import { demoMode } from "@/backend/auth/config";
import { pageNumber } from "@/backend/account/data";
import { redirect } from "next/navigation";

const title = "Story bundles and memberships | StoryWallah";
const description =
  "Compare story bundles, episode ranges, durations and one-time prices.";
export const metadata = {
  title,
  description,
  alternates: { canonical: "/offers" },
  openGraph: {
    type: "website",
    url: "/offers",
    title,
    description,
    siteName: "StoryWallah",
    images: ["/art/empire.webp"],
  },
};
export default async function Offers({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  if (demoMode) redirect("/#offers");
  const page = pageNumber((await searchParams).page);
  const rows = await shopOffers(page);
  return (
    <main id="main" className="wrap shop">
      <Link href="/stories" className="shop-back">
        ← Explore stories
      </Link>
      <div className="shop-title">
        <h1>Bundles & memberships</h1>
      </div>
      <p className="shop-note">
        One-time access to the listed stories. No automatic renewals or future
        titles.
      </p>
      <div className="package-grid">
        {rows.slice(0, 12).map((o) => (
          <article key={o.id} className="shop-box">
            <div className="cart-strip">
              <span>{o.offer_type}</span>
              <b>{money(o.selling_minor, o.currency)}</b>
            </div>
            <h2>{o.title}</h2>
            {o.ends_at && (
              <p>Available until {new Date(o.ends_at).toUTCString()}</p>
            )}
            {o.items.map((i, n) => (
              <section key={n}>
                <strong>{i.title}</strong>
                <p>
                  {i.plan} · Episodes {i.first}–{i.last} · {lengthLabel(i)}
                </p>
              </section>
            ))}
            <CartButton
              input={{ op: "add", entry: { id: o.id, kind: "bundle" } }}
            />
          </article>
        ))}
      </div>
      {!rows.length && <p>No current offers on this page.</p>}
      <nav className="mt-5">
        {page > 1 && <Link href={"/offers?page=" + (page - 1)}>Previous</Link>}
        {rows.length > 12 && (
          <Link href={"/offers?page=" + (page + 1)}>Next offers</Link>
        )}
      </nav>
    </main>
  );
}
