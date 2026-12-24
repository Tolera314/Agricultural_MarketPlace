/**
 * Centralized Application Error Classes & Error Catalog — AgriMarket
 *
 * Implements production-grade, human-readable, plain-English error definitions
 * with stable error codes, categories, HTTP statuses, and field-level mapping.
 * Protects database constraints, internal paths, and sensitive infrastructure.
 */
export type ErrorCategory = 'VALIDATION' | 'AUTHENTICATION' | 'AUTHORIZATION' | 'NOT_FOUND' | 'CONFLICT' | 'BUSINESS_RULE' | 'FILE_UPLOAD' | 'NOTIFICATION' | 'NETWORK' | 'SERVER';
export interface FieldErrors {
    [fieldName: string]: string;
}
/**
 * Base Application Error
 */
export declare class AppError extends Error {
    readonly statusCode: number;
    readonly code: string;
    readonly category: ErrorCategory;
    readonly field?: string | undefined;
    readonly fieldErrors?: FieldErrors | undefined;
    readonly isOperational: boolean;
    constructor(options: {
        message: string;
        statusCode?: number | undefined;
        code?: string | undefined;
        category?: ErrorCategory | undefined;
        field?: string | undefined;
        fieldErrors?: FieldErrors | undefined;
        isOperational?: boolean | undefined;
    });
}
/**
 * 400 Bad Request — Input & Form Validation Errors
 */
export declare class ValidationError extends AppError {
    constructor(message: string, field?: string, fieldErrors?: FieldErrors, code?: string);
}
/**
 * 401 Unauthorized — Authentication Failures & Session Expirations
 */
export declare class AuthenticationError extends AppError {
    constructor(message?: string, code?: string, field?: string);
}
/**
 * 403 Forbidden — Insufficient Permissions & Role Guard Violations
 */
export declare class ForbiddenError extends AppError {
    constructor(message?: string, code?: string);
}
/**
 * 404 Not Found — Resource Lookup Failures
 */
export declare class NotFoundError extends AppError {
    constructor(resourceName?: string, code?: string, field?: string);
}
/**
 * 409 Conflict — Unique Constraints, State Collisions & In-Transit Locks
 */
export declare class ConflictError extends AppError {
    constructor(message: string, code?: string, field?: string);
}
/**
 * 400 / 422 Business Rule Error — Inventory, Order State & Domain Rules
 */
export declare class BusinessRuleError extends AppError {
    constructor(message: string, code?: string, field?: string, statusCode?: number);
}
/**
 * 400 File Upload Error — Size, Format, or Storage Rejection
 */
export declare class FileUploadError extends AppError {
    constructor(message: string, code?: string, field?: string);
}
/**
 * 503 Service Unavailable — Database connection or third-party outage
 */
export declare class ServiceUnavailableError extends AppError {
    constructor(message?: string, code?: string);
}
/**
 * Translates Prisma & PostgreSQL errors into safe, plain-English AppError instances.
 * Guarantees zero leakage of SQL tables, column names, or ORM internal stack traces.
 */
export declare function translateDatabaseError(err: any): AppError;
/**
 * Translates Multer file upload errors into clear, actionable plain English.
 */
export declare function translateMulterError(err: any): FileUploadError;
//# sourceMappingURL=errors.d.ts.map