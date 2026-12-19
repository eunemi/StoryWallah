import { design } from "@/admin/design";
import { getCatalog } from "@/backend/catalog";
import { Bookmarks } from "@/account/Bookmarks";
import { Storefront } from "@/components/Storefront";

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
