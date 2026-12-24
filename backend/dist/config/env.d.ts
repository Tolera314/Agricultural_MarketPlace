export declare const DEFAULT_HOSTED_FRONTEND_URL = "https://agricultural-market-place.vercel.app";
export declare const DEFAULT_HOSTED_BACKEND_URL = "https://agricultural-marketplace-hthx.onrender.com";
/**
 * Cleanly extracts an environment variable value, stripping inline `#` comments,
 * surrounding quotes, and leading/trailing whitespace.
 */
export declare function getCleanEnv(val?: string | null, fallback?: string): string;
export declare function isLoopbackUrl(rawUrl: string): boolean;
/**
 * Resolves the canonical frontend base URL (never returns trailing slashes or `#` comments).
 * When `preferHosted` is true (e.g. links sent inside external emails or SMS), loopback URLs
 * are avoided in favor of explicit hosted origins or the default hosted frontend domain.
 */
export declare function getFrontendUrl(options?: {
    preferHosted?: boolean;
}): string;
/**
 * Resolves the canonical backend base URL from `.env` cleanly without comments/trailing slashes.
 */
export declare function getBackendUrl(fallbackPort?: string | number): string;
/**
 * Robustly loads the centralized root .env file from the repository root,
 * regardless of whether the working directory is the repo root or backend/.
 */
export declare function loadCentralizedEnv(): void;
declare const _default: NodeJS.ProcessEnv;
export default _default;
//# sourceMappingURL=env.d.ts.map