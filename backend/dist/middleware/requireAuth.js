import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
export function getJwtSecret() {
    const secret = process.env.JWT_SECRET?.trim();
    if (process.env.NODE_ENV === 'production') {
        if (!secret || secret === 'changeme_dev_secret' || secret.length < 16) {
            throw new Error('JWT_SECRET must be securely configured in production.');
        }
        return secret;
    }
    return secret || 'changeme_dev_secret';
}
// Dev bypass: strictly disabled in production and requires explicit env opt-in + >= 32-char secret
const DEV_BYPASS_HEADER = 'x-dev-admin-bypass';
export function isDevBypassAuthorized(bypassHeader) {
    if (process.env.NODE_ENV === 'production')
        return false;
    if (process.env.ENABLE_DEV_ADMIN_BYPASS !== 'true')
        return false;
    if (typeof bypassHeader !== 'string' || bypassHeader.length === 0)
        return false;
    const secret = process.env.DEV_BYPASS_SECRET?.trim() || '';
    if (secret.length < 32)
        return false;
    const headerBuf = Buffer.from(bypassHeader, 'utf8');
    const secretBuf = Buffer.from(secret, 'utf8');
    if (headerBuf.length !== secretBuf.length)
        return false;
    return crypto.timingSafeEqual(headerBuf, secretBuf);
}
export function sanitizeActorId(actorId) {
    if (!actorId || actorId.startsWith('dev-'))
        return null;
    return actorId;
}
/**
 * Verifies JWT from Authorization Bearer header or secure cookie,
 * verifies tokenVersion & active status against the database,
 * and attaches verified auth payload to req.auth.
 */
export async function requireAuth(req, res, next) {
    if (isDevBypassAuthorized(req.headers[DEV_BYPASS_HEADER])) {
        console.warn(`[Security Audit] Dev admin bypass authorized for ${req.method} ${req.originalUrl}`);
        req.auth = { sub: 'dev-admin', role: 'SUPERADMIN' };
        return next();
    }
    // 1. Extract token from Authorization Bearer header
    let token = null;
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
        token = header.slice(7).trim();
    }
    // 2. Fallback to HttpOnly cookie if header is not present
    if (!token && req.cookies) {
        token = req.cookies.accessToken || req.cookies.token || null;
    }
    // 3. Fallback to query parameter token strictly for GET document download endpoints
    if (!token &&
        req.method === 'GET' &&
        typeof req.originalUrl === 'string' &&
        req.originalUrl.includes('/documents/') &&
        req.query?.token &&
        typeof req.query.token === 'string') {
        token = req.query.token;
    }
    if (!token) {
        return res.status(401).json({
            success: false,
            error: {
                code: 'AUTH_REQUIRED',
                message: 'Authentication required. Please sign in to access this resource.',
                status: 401,
            },
        });
    }
    let payload;
    try {
        payload = jwt.verify(token, getJwtSecret());
    }
    catch (err) {
        const isExpired = err?.name === 'TokenExpiredError';
        return res.status(401).json({
            success: false,
            error: {
                code: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
                message: isExpired
                    ? 'Your session has expired. Please refresh your session or sign in again.'
                    : 'Invalid or tampered authentication token.',
            },
        });
    }
    // Enforce session revocation & active status when backed by a DB user row
    if (payload?.sub) {
        try {
            const dbUser = await prisma.user.findUnique({
                where: { id: payload.sub },
                select: { isActive: true, tokenVersion: true, role: true },
            });
            if (!dbUser && process.env.NODE_ENV === 'production') {
                return res.status(401).json({
                    success: false,
                    error: {
                        code: 'ACCOUNT_NOT_FOUND',
                        message: 'Your account no longer exists. Please sign in again.',
                        status: 401,
                    },
                });
            }
            if (dbUser) {
                if (!dbUser.isActive) {
                    return res.status(401).json({
                        success: false,
                        error: {
                            code: 'ACCOUNT_DEACTIVATED',
                            message: 'Your account has been deactivated. Please contact support.',
                            status: 401,
                        },
                    });
                }
                if (typeof payload.tokenVersion === 'number'
                    ? dbUser.tokenVersion !== payload.tokenVersion
                    : dbUser.tokenVersion > 1) {
                    return res.status(401).json({
                        success: false,
                        error: {
                            code: 'TOKEN_REVOKED',
                            message: 'Your session has been revoked. Please sign in again.',
                            status: 401,
                        },
                    });
                }
                payload = {
                    sub: payload.sub,
                    role: dbUser.role,
                    tokenVersion: dbUser.tokenVersion,
                };
            }
        }
        catch (dbErr) {
            return next(dbErr);
        }
    }
    req.auth = payload;
    return next();
}
function formatRoleName(role) {
    switch (role) {
        case 'BUYER': return 'Customer (Buyer)';
        case 'FARMER': return 'Farmer (Seller)';
        case 'DELIVERY_WORKER': return 'Delivery Courier';
        case 'ADMIN': return 'Administrator';
        case 'SUPERADMIN': return 'System Administrator';
        default: return role;
    }
}
/**
 * Middleware factory: Enforce role-based access control (RBAC)
 */
export function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.auth) {
            return res.status(401).json({
                success: false,
                error: {
                    code: 'AUTH_REQUIRED',
                    message: 'Please sign in to access this feature.',
                    status: 401,
                },
            });
        }
        if (!roles.includes(req.auth.role)) {
            const friendlyRoles = roles.map(formatRoleName).join(' or ');
            return res.status(403).json({
                success: false,
                error: {
                    code: 'FORBIDDEN_ROLE',
                    message: `Access denied. This feature is reserved for ${friendlyRoles} accounts.`,
                    status: 403,
                },
            });
        }
        return next();
    };
}
/**
 * Optional authentication middleware: attaches verified req.auth if a valid Bearer
 * token or cookie is present, otherwise allows anonymous access without throwing.
 */
export async function optionalAuth(req, _res, next) {
    let token = null;
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
        token = header.slice(7).trim();
    }
    if (!token && req.cookies) {
        token = req.cookies.accessToken || req.cookies.token || null;
    }
    if (!token)
        return next();
    try {
        const payload = jwt.verify(token, getJwtSecret());
        if (payload?.sub) {
            const dbUser = await prisma.user.findUnique({
                where: { id: payload.sub },
                select: { id: true, role: true, isActive: true, tokenVersion: true },
            });
            if (dbUser &&
                dbUser.isActive &&
                (typeof payload.tokenVersion !== 'number' || dbUser.tokenVersion === payload.tokenVersion)) {
                req.auth = {
                    sub: dbUser.id,
                    role: dbUser.role,
                    tokenVersion: dbUser.tokenVersion,
                };
            }
        }
    }
    catch {
        // Ignore expired/invalid token for optional public endpoints
    }
    return next();
}
/**
 * Standard alias for backwards compatibility
 */
export const authMiddleware = requireAuth;
//# sourceMappingURL=requireAuth.js.map