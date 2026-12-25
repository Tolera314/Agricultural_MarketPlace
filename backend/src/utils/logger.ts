import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { extractRequestMeta, runWithRequestMeta } from './requestMeta.js';

const REDACTED_KEYS = new Set([
  'password',
  'newpassword',
  'confirmpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'authorization',
  'otp',
  'otpcode',
  'credential',
  'idtoken',
  'apikey',
]);

export function sanitizeForLog(input: unknown, depth = 0): unknown {
  if (depth > 5 || input === null || input === undefined) return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeForLog(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeForLog(v, depth + 1);
      }
    }
    return out;
  }
  return input;
}

type LogLevel = 'info' | 'warn' | 'error';

function emitLog(level: LogLevel, event: string, meta?: Record<string, unknown>) {
  const sanitized = meta ? (sanitizeForLog(meta) as Record<string, unknown>) : {};
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    service: 'agrimarket-backend',
    event,
    ...sanitized,
  };

  if (process.env.NODE_ENV === 'production' || process.env.LOG_FORMAT === 'json') {
    const line = JSON.stringify(payload);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
    return;
  }

  if (process.env.NODE_ENV === 'test' && level === 'info') {
    return;
  }

  const reqPrefix = sanitized.requestId ? ` [req:${String(sanitized.requestId)}]` : '';
  const summary = Object.keys(sanitized).length > 0 ? ` ${JSON.stringify(sanitized)}` : '';
  if (level === 'error') console.error(`[ERROR]${reqPrefix} ${event}${summary}`);
  else if (level === 'warn') console.warn(`[WARN]${reqPrefix} ${event}${summary}`);
  else console.log(`[INFO]${reqPrefix} ${event}${summary}`);
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => emitLog('info', event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => emitLog('warn', event, meta),
  error: (event: string, meta?: Record<string, unknown>) => emitLog('error', event, meta),
};

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Assigns a correlation ID per HTTP request (`X-Request-Id`) and logs structured
 * completion telemetry without exposing secrets.
 */
export function requestCorrelationMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.headers['x-request-id'];
  const incomingStr = Array.isArray(incoming) ? incoming[0] : incoming;
  const requestId =
    incomingStr && SAFE_REQUEST_ID_REGEX.test(incomingStr.trim())
      ? incomingStr.trim()
      : crypto.randomUUID();

  (req as Request & { requestId?: string }).requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    if (req.path === '/health' && res.statusCode < 400) return;
    logger.info('http_request', {
      requestId,
      method: req.method,
      path: req.originalUrl || req.url,
      statusCode: res.statusCode,
      durationMs,
      userId: (req as Request & { auth?: { sub?: string } }).auth?.sub || undefined,
    });
  });

  runWithRequestMeta(extractRequestMeta(req, requestId), () => {
    next();
  });
}
