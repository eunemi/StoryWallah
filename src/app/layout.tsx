import { site, readOnlyPreview } from "@/auth/config";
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
    metadataBase: new URL(site),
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
        {readOnlyPreview && (
          <div
            role="status"
            className="bg-amber-100 text-zinc-900 text-center py-2 px-4 text-sm"
          >
            Catalog preview · Sign-in, purchases and delivery are off.
          </div>
        )}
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
