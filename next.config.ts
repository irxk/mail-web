import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: process.cwd(),
  // Hide the floating Next.js "N" badge in development.
  devIndicators: false,
  serverExternalPackages: ["sanitize-html"],
  experimental: {
    // Keep server actions modest; this app is API-first.
    serverActions: { bodySizeLimit: "2mb" },
  },
};

export default nextConfig;
