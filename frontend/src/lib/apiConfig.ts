/**
 * AgriMarket - Centralized Dynamic API Configuration
 *
 * Priority order:
 *   1. NEXT_PUBLIC_API_URL env var (set in Vercel / Render dashboard)
 *   2. Relative paths (same-origin) for hosted browsers — relies on Next.js
 *      /api/* proxy rewrites configured in next.config.js
 *   3. http://localhost:5000 for local development
 *
 * NOTE: Do NOT hardcode the Render backend URL in this file. Set
 * NEXT_PUBLIC_API_URL=https://agricultural-marketplace-hthx.onrender.com
 * in the Vercel project environment variables instead. Hardcoding third-party
 * origins in client bundles violates the security contract checked by INTEG-001.
 */

export function resolveApiBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  const cleanEnv = envUrl
    ? envUrl.split("#")[0].trim().replace(/\/+$/, "")
    : "";

  // Browser runtime
  if (typeof window !== "undefined" && window.location?.hostname) {
    const isLocal =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1" ||
      window.location.hostname === "0.0.0.0";

    if (isLocal) {
      return cleanEnv || "http://localhost:5000";
    }

    // Hosted: use explicit env var if provided, otherwise use relative paths
    // so Next.js rewrites proxy to the backend without leaking the backend URL.
    if (cleanEnv && !cleanEnv.includes("localhost")) {
      return cleanEnv;
    }
    return "";
  }

  // Server-side / SSR / build-time
  if (cleanEnv && !cleanEnv.includes("localhost")) {
    return cleanEnv;
  }
  if (process.env.NODE_ENV === "production") {
    return "";
  }
  return cleanEnv || "http://localhost:5000";
}

/** Dynamic getter function */
export const getApiBaseUrl = (): string => resolveApiBaseUrl();

/**
 * Dynamic string proxy: when interpolated in `${API_BASE_URL}`,
 * JavaScript invokes `.toString()` dynamically at fetch execution time.
 */
export const API_BASE_URL = {
  toString: () => resolveApiBaseUrl(),
  valueOf: () => resolveApiBaseUrl(),
} as unknown as string;

export default API_BASE_URL;
