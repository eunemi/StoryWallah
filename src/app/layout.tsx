import { cookies } from "next/headers";
import { MergeCart } from "@/cart/Controls";
import { guestKey } from "@/cart/service";
import { design } from "@/admin/design";
import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/cinzel";
import "./globals.css";
import { ViewerProvider } from "@/account/Viewer";
import { session } from "@/auth/server";
import { Playback } from "@/components/Player";
import { Shell } from "@/components/Shell";

export async function generateMetadata(): Promise<Metadata> {
  const config = await design();
  return {
    icons: config.favicon ? { icon: config.favicon } : undefined,
    metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
    title: "StoryWallah — Discover Audio Stories",
    description:
      "Explore fantasy epics, haunted mansions and timeless romances. Discover audio series and listen to free story previews on StoryWallah.",
    openGraph: { type: "website", siteName: "StoryWallah" },
  };
}
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {(await session()) && (await cookies()).has(guestKey) && <MergeCart />}
        <ViewerProvider account={(await session()) ? { ids: [] } : null}>
          <Playback>
            <Shell site={await design()}>{children}</Shell>
          </Playback>
        </ViewerProvider>
      </body>
    </html>
  );
}
