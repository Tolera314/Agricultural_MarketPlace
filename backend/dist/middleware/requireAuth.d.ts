import type { Request, Response, NextFunction } from 'express';
export declare function getJwtSecret(): string;
export declare function isDevBypassAuthorized(bypassHeader: string | string[] | undefined): boolean;
export declare function sanitizeActorId(actorId?: string | null): string | null;
export interface AuthPayload {
    sub: string;
    role: string;
    tokenVersion?: number;
}
/** Extend Express Request to carry the verified auth payload */
declare global {
    namespace Express {
        interface Request {
            auth?: AuthPayload;
        }
    }
}
/**
 * Verifies JWT from Authorization Bearer header or secure cookie,
 * verifies tokenVersion & active status against the database,
 * and attaches verified auth payload to req.auth.
 */
export declare function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * Middleware factory: Enforce role-based access control (RBAC)
 */
export declare function requireRole(...roles: string[]): (req: Request, res: Response, next: NextFunction) => void | Response<any, Record<string, any>>;
/**
 * Optional authentication middleware: attaches verified req.auth if a valid Bearer
 * token or cookie is present, otherwise allows anonymous access without throwing.
 */
export declare function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void>;
/**
 * Standard alias for backwards compatibility
 */
export declare const authMiddleware: typeof requireAuth;
//# sourceMappingURL=requireAuth.d.ts.map