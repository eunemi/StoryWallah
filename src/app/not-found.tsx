import Link from "next/link";
export const metadata = {
  title: "Page not found | StoryWallah",
  robots: { index: false, follow: false },
};
export default function Missing() {
  return (
    <main id="main" className="empty-results min-h-[60vh]">
      <p className="text-gold">404</p>
      <h1 className="font-bold text-3xl">Page not found</h1>
      <p>This page or story isn’t available.</p>
      <Link className="btn primary" href="/stories">
        Explore Stories
      </Link>
    </main>
  );
}
