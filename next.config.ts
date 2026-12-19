import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: ["razorpay", "grammy"],
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  devIndicators: false,
  images: {
    remotePatterns: process.env.SUPABASE_URL?.startsWith("https://")
      ? [
          new URL(
            "/storage/v1/object/public/catalog/**",
            process.env.SUPABASE_URL,
          ),
        ]
      : [],
    maximumRedirects: 0,
    qualities: [75, 90],
  },
};
export default config;
