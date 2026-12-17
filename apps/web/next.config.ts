import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hides the floating "N" Next.js dev badge (dev mode only; never shown in production).
  devIndicators: false,
  transpilePackages: ["@gituni/contracts"],
  serverExternalPackages: ["pdfkit", "nodemailer", "typescript", "tar-stream"],
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/api/public/analyze": [
      "../../packages/config/*.yaml",
      "../../node_modules/typescript/lib/lib*.d.ts",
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
