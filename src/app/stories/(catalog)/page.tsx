import { search, type Params } from "@/data/search";
import { Explore } from "@/components/Explore";
const title = "Explore Audio Stories | StoryWallah";
const description =
  "Browse audio series by genre, language, price and release status. Listen to free previews before choosing a plan.";
export const metadata = {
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
  return <Explore result={search(await searchParams)} />;
}
