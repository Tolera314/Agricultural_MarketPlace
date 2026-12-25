import type { Request, Response, NextFunction } from 'express';
export declare function sanitizeForLog(input: unknown, depth?: number): unknown;
export declare const logger: {
    info: (event: string, meta?: Record<string, unknown>) => void;
    warn: (event: string, meta?: Record<string, unknown>) => void;
    error: (event: string, meta?: Record<string, unknown>) => void;
};
/**
 * Assigns a correlation ID per HTTP request (`X-Request-Id`) and logs structured
 * completion telemetry without exposing secrets.
 */
export declare function requestCorrelationMiddleware(req: Request, res: Response, next: NextFunction): void;
//# sourceMappingURL=logger.d.ts.map