import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{source:"/sw.js",headers:[{key:"Content-Type",value:"text/javascript; charset=utf-8"},{key:"Cache-Control",value:"no-cache, no-store, must-revalidate"},{key:"Service-Worker-Allowed",value:"/"}]}];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "26mb"
    }
  }
};

export default nextConfig;
