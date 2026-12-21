import type { MetadataRoute } from "next";
import { site } from "@/backend/auth/config";
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  if (process.env.APP_ENV === "staging")
    return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/auth/", "/admin/", "/account/", "/orders/"],
    },
    sitemap: new URL("/sitemap.xml", site).href,
  };
}
