import type { Request, Response, NextFunction } from 'express';
/**
 * Sanitizes request details before logging to prevent credential leakage.
 */
export declare function sanitizeRequestLog(reqOrBody: any): any;
/**
 * Centralized Application Error Handling Middleware
 * Ensures every error returned from the backend is:
 * 1. Safe (no stack traces, database schema, or internal paths in responses)
 * 2. Human-readable and actionable in plain English
 * 3. Uniformly structured with { success: false, error: { code, message, field, fieldErrors, status } }
 * 4. Truthfully reporting HTTP statuses (400 for validation, 401 for auth, 403 for permission, 404 for missing, 409 for conflict, 500 for unexpected)
 */
export declare function errorHandler(err: any, req: Request, res: Response, next: NextFunction): void | Response<any, Record<string, any>>;
export default errorHandler;
//# sourceMappingURL=errorHandler.d.ts.map