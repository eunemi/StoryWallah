import { design } from "@/backend/admin/design";
import { getCatalog } from "@/backend/catalog";
import { Bookmarks } from "@/frontend/account/Bookmarks";
import { Storefront } from "@/frontend/components/Storefront";

export const metadata = {
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    title: "StoryWallah — Discover Audio Stories",
    siteName: "StoryWallah",
    url: "/",
    description: "Discover audio stories by genre and listen to free previews.",
    images: [{ url: "/art/empire.webp", alt: "God King Emperor" }],
  },
};
export default async function Home() {
  const data = await getCatalog();
  const { hero } = await design();
  const catalog = hero
    ? {
        ...data,
        featured: data.featured.map((s, i) =>
          i ? s : { ...s, media: { ...s.media, banner: hero } },
        ),
      }
    : data;
  return (
    <Bookmarks items={catalog.collections.flatMap((s) => s.items)}>
      <Storefront catalog={catalog} />
    </Bookmarks>
  );
}
