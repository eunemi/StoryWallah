import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/cinzel";
import "./globals.css";
import { ViewerProvider } from "@/account/Viewer";
import { wishlist } from "@/account/data";
import { Shell } from "@/components/Shell";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
  title: "StoryWallah — Discover Audio Stories",
  description:
    "Explore fantasy epics, haunted mansions and timeless romances. Discover audio series and listen to free story previews on StoryWallah.",
  openGraph: { type: "website", siteName: "StoryWallah" },
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <ViewerProvider account={await wishlist()}>
          <Shell>{children}</Shell>
        </ViewerProvider>
      </body>
    </html>
  );
}
