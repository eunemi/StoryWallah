import type { MetadataRoute } from "next";
import { site, demoMode } from "@/backend/auth/config";
import { publicRpc, catalogId } from "@/backend/database";
import { z } from "zod";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paths = demoMode ? ["/", "/stories"] : ["/", "/stories", "/offers"];
  if (demoMode) {
    const { published } = await import("@/backend/data/catalog");
    for (const { story } of published) paths.push("/stories/" + story.slug);
  } else {
    let after_slug = "";
    const schema = z.array(z.object({ slug: catalogId })).max(500);
    while (paths.length < 50000) {
      const rows = await publicRpc("indexable_stories", { after_slug }, schema);
      for (const { slug } of rows) paths.push("/stories/" + slug);
      if (rows.length < 500) break;
      after_slug = rows.at(-1)!.slug;
    }
  }
  return paths.slice(0, 50000).map((p) => ({ url: new URL(p, site).href }));
}
