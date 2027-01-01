import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://api.razorpay.com\")" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // The Content Security Policy is set per request in src/proxy.ts, because it carries a fresh nonce.
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Development only: allows opening the dev server via 127.0.0.1 as well as localhost. No effect in production.
  allowedDevOrigins: ["127.0.0.1"],
  // GPX uploads go through server actions; the default limit is 1 MB but the form allows 5 MB.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  // Resized banners are kept for a week instead of 4 hours. To replace a banner, give the new file a new name.
  images: { minimumCacheTTL: 7 * 24 * 60 * 60 },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
