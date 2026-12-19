import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 生成 .next/standalone，服务器上只需 Node.js 即可运行，无需完整 node_modules。
  output: "standalone",
  typedRoutes: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    cpus: 1,
    workerThreads: false,
    staticGenerationMaxConcurrency: 1,
    staticGenerationMinPagesPerWorker: 1,
  },
};

export default nextConfig;
