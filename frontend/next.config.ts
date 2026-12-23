import type { NextConfig } from "next";

const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8787";

const nextConfig: NextConfig = {
  // E2E は接続先の違うビルドを作るため、通常のビルドを上書きしない場所へ出す。
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // 画面からは同一オリジンの /api を呼び、Go へプロキシする。
  // NEXT_PUBLIC_API_BASE を設定すると、プロキシを通さず CORS で直接呼ぶ。
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
  async redirects() {
    return [{ source: "/", destination: "/estimates", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
