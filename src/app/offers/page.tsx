import Link from "next/link";
import { z } from "zod";
import { publicRpc, catalogId, currency, minor } from "@/backend/database";
import { money } from "@/domain/catalog";
import { CartButton } from "@/cart/Controls";
import { lengthLabel } from "@/cart/model";
import { demoMode } from "@/auth/config";
import { pageNumber } from "@/account/data";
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
const offers = z.array(
  z.object({
    id: catalogId,
    title: z.string(),
    offer_type: z.string(),
    selling_minor: minor,
    currency,
    ends_at: z.string().nullable(),
    items: z.array(
      z.object({
        title: z.string(),
        plan: z.string(),
        first: z.int(),
        last: z.int(),
        unit: z.string(),
        count: z.int().nullable(),
      }),
    ),
  }),
);
export default async function Offers({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  if (demoMode) redirect("/#offers");
  const page = pageNumber((await searchParams).page);
  const rows = await publicRpc("shop_offers", { page_no: page }, offers);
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
