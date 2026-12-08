import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  // The project has no ESLint setup; types are still checked during `next build`.
  eslint: { ignoreDuringBuilds: true },
  // The dev-only "N" badge sat on top of the sidebar's Log out button.
  devIndicators: { position: "bottom-right" },
  // The browser calls /api/... on the dashboard; Next.js forwards it to the API server.
  // This avoids cross-origin (CORS) setup between port 3000 and port 4000.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/:path*` }];
  },
};

export default nextConfig;
