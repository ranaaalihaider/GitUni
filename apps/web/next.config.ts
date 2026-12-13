import path from "node:path";
import type { NextConfig } from "next";

// The guest analyzer runs in a separate Node process, outside Next's import graph.
const publicAnalyzerDependencies = [
  "typescript", "js-yaml", "argparse", "tar-stream", "b4a", "bare-*",
  "fast-fifo", "streamx", "events-universal", "text-decoder", "teex",
];

const nextConfig: NextConfig = {
  transpilePackages: ["@gituni/contracts"],
  serverExternalPackages: ["pdfkit", "nodemailer"],
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/api/public/analyze": [
      "../../services/worker/package.json",
      "../../services/worker/src/**/*.ts",
      "../../packages/config/*.yaml",
      ...publicAnalyzerDependencies.map((name) => `../../node_modules/${name}/**/*`),
    ],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
