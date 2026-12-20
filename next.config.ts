import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: ["razorpay", "grammy"],
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  async headers() {
    const privateHeaders = [
      { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
      { key: "Cache-Control", value: "private, no-store" },
    ];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Content-Security-Policy",
            value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'",
          },
          {
            key: "Permissions-Policy",
            value: "geolocation=(), microphone=(), camera=()",
          },
          ...(process.env.SITE_URL?.startsWith("https://")
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
            : []),
        ],
      },
      ...[
        "admin",
        "account",
        "auth",
        "orders",
        "checkout",
        "cart",
        "api",
        "register",
        "login",
        "forgot-password",
        "reset-password",
        "verify-email",
      ].map((prefix) => ({
        source: "/" + prefix + "/:path*",
        headers: privateHeaders,
      })),
    ];
  },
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
