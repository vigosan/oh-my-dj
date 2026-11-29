import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/es/estadisticas", destination: "/es/stats" }];
  },
  async redirects() {
    return [{ source: "/es/stats", destination: "/es/estadisticas", permanent: true }];
  },
};

export default nextConfig;
