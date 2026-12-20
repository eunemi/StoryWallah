import type { NextConfig } from "next";
const config: NextConfig = {
  serverExternalPackages: ["razorpay", "grammy"],
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  async headers() {
    const preview =
      process.env.APP_ENV === "staging" || process.env.VERCEL_ENV === "preview";
    const privateHeaders = [
      { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
      { key: "Cache-Control", value: "private, no-store" },
    ];
    return [
      {
        source: "/:path*",
        headers: [
          ...(preview
            ? [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }]
            : []),
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Content-Security-Policy",
            value: [
              "base-uri 'self'",
              "object-src 'none'",
              "frame-ancestors 'none'",
              ...(process.env.APP_ENV === "production" || preview
                ? [
                    "upgrade-insecure-requests",
                    "script-src 'self' 'unsafe-inline' https://*.razorpay.com https://vercel.live",
                    "frame-src 'self' https://*.razorpay.com https://www.youtube-nocookie.com https://player.vimeo.com https://vercel.live",
                    "connect-src 'self' https://*.razorpay.com https://*.razorpay.in https://vercel.live " +
                      (process.env.SUPABASE_URL
                        ? new URL(process.env.SUPABASE_URL).origin
                        : ""),
                  ]
                : []),
            ].join("; "),
          },
          {
            key: "Permissions-Policy",
            value: "geolocation=(), microphone=(), camera=()",
          },
          ...(process.env.VERCEL_ENV === "preview" ||
          process.env.SITE_URL?.startsWith("https://")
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
