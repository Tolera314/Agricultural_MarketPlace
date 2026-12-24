import type { NextConfig } from "next";
import path from "path";
import fs from "fs";

// Load root .env file natively in Node 22
try {
  const rootEnv = path.resolve(process.cwd(), "../.env");
  if (fs.existsSync(rootEnv)) {
    process.loadEnvFile(rootEnv);
  }
} catch {
  // ignore
}

const DEFAULT_BACKEND_URL = "https://agricultural-marketplace-hthx.onrender.com";

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || process.env.BACKEND_URL;
const resolvedApiUrl = rawApiUrl
  ? rawApiUrl.split('#')[0].trim().replace(/\/+$/, '')
  : DEFAULT_BACKEND_URL;

const rawMapStyleUrl = process.env.NEXT_PUBLIC_MAP_STYLE_URL;
const resolvedMapStyleUrl = rawMapStyleUrl ? rawMapStyleUrl.split('#')[0].trim() : '';

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
        pathname: '/**',
      },
    ],
  },
  env: {
    NEXT_PUBLIC_API_URL: resolvedApiUrl,
    ...(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
      ? { NEXT_PUBLIC_GOOGLE_CLIENT_ID: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID.split('#')[0].trim() }
      : {}),
    ...(resolvedMapStyleUrl ? { NEXT_PUBLIC_MAP_STYLE_URL: resolvedMapStyleUrl } : {}),
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${resolvedApiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
