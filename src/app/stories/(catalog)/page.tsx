import { search, type Params } from "@/backend/catalog";
import { Bookmarks } from "@/frontend/account/Bookmarks";
import { Explore } from "@/frontend/components/Explore";
const title = "Explore Audio Stories | StoryWallah";
const description =
  "Browse audio series by genre, language, price and release status. Listen to free previews before choosing a plan.";
export const metadata = {
  alternates: { canonical: "/stories" },
  title,
  description,
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "StoryWallah",
    url: "/stories",
    images: ["/art/empire.webp"],
  },
};
export default async function Stories({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const result = await search(await searchParams);
  return (
    <Bookmarks items={result.items}>
      <Explore result={result} />
    </Bookmarks>
  );
}
