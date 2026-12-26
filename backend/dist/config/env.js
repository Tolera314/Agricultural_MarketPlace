import path from 'path';
import fs from 'fs';
import dns from 'node:dns';
import net from 'node:net';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
// Prefer IPv4 DNS resolution and disable Happy Eyalls socket racing so external APIs
// (Groq, Jina, Neon, Brevo, Geez SMS) do not stall when IPv6 traffic is unavailable on the host.
dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
    net.setDefaultAutoSelectFamily(false);
}
export const DEFAULT_HOSTED_FRONTEND_URL = 'https://agricultural-market-place.vercel.app';
export const DEFAULT_HOSTED_BACKEND_URL = 'https://agricultural-marketplace-hthx.onrender.com';
/**
 * Cleanly extracts an environment variable value, stripping inline `#` comments,
 * surrounding quotes, and leading/trailing whitespace.
 */
export function getCleanEnv(val, fallback = '') {
    if (!val)
        return fallback;
    let cleaned = val.trim();
    const hashIdx = cleaned.search(/\s+#|^#/);
    if (hashIdx >= 0) {
        cleaned = cleaned.slice(0, hashIdx).trim();
    }
    if ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
        (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
        cleaned = cleaned.slice(1, -1).trim();
    }
    if (!cleaned || cleaned === 'undefined' || cleaned === 'null') {
        return fallback;
    }
    return cleaned;
}
export function isLoopbackUrl(rawUrl) {
    try {
        const parsed = new URL(rawUrl);
        return (parsed.hostname === 'localhost' ||
            parsed.hostname === '127.0.0.1' ||
            parsed.hostname === '0.0.0.0');
    }
    catch {
        return /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(rawUrl);
    }
}
/**
 * Resolves the canonical frontend base URL (never returns trailing slashes or `#` comments).
 * When `preferHosted` is true (e.g. links sent inside external emails or SMS), loopback URLs
 * are avoided in favor of explicit hosted origins or the default hosted frontend domain.
 */
export function getFrontendUrl(options = {}) {
    const configured = getCleanEnv(process.env.FRONTEND_URL).replace(/\/+$/, '');
    const allowedList = getCleanEnv(process.env.ALLOWED_ORIGINS)
        .split(',')
        .map((entry) => getCleanEnv(entry).replace(/\/+$/, ''))
        .filter(Boolean);
    if (configured && (!options.preferHosted || !isLoopbackUrl(configured))) {
        return configured;
    }
    const hostedAllowed = allowedList.find((entry) => /^https?:\/\//i.test(entry) && !isLoopbackUrl(entry));
    if (hostedAllowed)
        return hostedAllowed;
    if (options.preferHosted || process.env.NODE_ENV === 'production') {
        return DEFAULT_HOSTED_FRONTEND_URL;
    }
    return configured || 'http://localhost:3000';
}
/**
 * Resolves the canonical backend base URL from `.env` cleanly without comments/trailing slashes.
 */
export function getBackendUrl(fallbackPort = 5000) {
    const configured = getCleanEnv(process.env.BACKEND_URL).replace(/\/+$/, '');
    if (configured)
        return configured;
    if (process.env.NODE_ENV === 'production') {
        return DEFAULT_HOSTED_BACKEND_URL;
    }
    return `http://localhost:${fallbackPort}`;
}
/**
 * Robustly loads the centralized root .env file from the repository root,
 * regardless of whether the working directory is the repo root or backend/.
 */
export function loadCentralizedEnv() {
    const parentEnv = path.resolve(process.cwd(), '../.env');
    if (fs.existsSync(parentEnv)) {
        dotenv.config({ path: parentEnv });
        return;
    }
    const cwdEnv = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(cwdEnv)) {
        dotenv.config({ path: cwdEnv });
        return;
    }
    try {
        const currentFilePath = fileURLToPath(import.meta.url);
        const candidateRoot = path.resolve(path.dirname(currentFilePath), '../../../.env');
        if (fs.existsSync(candidateRoot)) {
            dotenv.config({ path: candidateRoot });
            return;
        }
    }
    catch {
        // ignore
    }
    dotenv.config();
}
loadCentralizedEnv();
export default process.env;
//# sourceMappingURL=env.js.map