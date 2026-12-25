import crypto from 'node:crypto';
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
export function sanitizeForLog(input, depth = 0) {
    if (depth > 5 || input === null || input === undefined)
        return input;
    if (Array.isArray(input)) {
        return input.map((item) => sanitizeForLog(item, depth + 1));
    }
    if (typeof input === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(input)) {
            if (REDACTED_KEYS.has(k.toLowerCase())) {
                out[k] = '[REDACTED]';
            }
            else {
                out[k] = sanitizeForLog(v, depth + 1);
            }
        }
        return out;
    }
    return input;
}
function emitLog(level, event, meta) {
    const sanitized = meta ? sanitizeForLog(meta) : {};
    const payload = {
        timestamp: new Date().toISOString(),
        level,
        service: 'agrimarket-backend',
        event,
        ...sanitized,
    };
    if (process.env.NODE_ENV === 'production' || process.env.LOG_FORMAT === 'json') {
        const line = JSON.stringify(payload);
        if (level === 'error')
            console.error(line);
        else if (level === 'warn')
            console.warn(line);
        else
            console.log(line);
        return;
    }
    if (process.env.NODE_ENV === 'test' && level === 'info') {
        return;
    }
    const reqPrefix = sanitized.requestId ? ` [req:${String(sanitized.requestId)}]` : '';
    const summary = Object.keys(sanitized).length > 0 ? ` ${JSON.stringify(sanitized)}` : '';
    if (level === 'error')
        console.error(`[ERROR]${reqPrefix} ${event}${summary}`);
    else if (level === 'warn')
        console.warn(`[WARN]${reqPrefix} ${event}${summary}`);
    else
        console.log(`[INFO]${reqPrefix} ${event}${summary}`);
}
export const logger = {
    info: (event, meta) => emitLog('info', event, meta),
    warn: (event, meta) => emitLog('warn', event, meta),
    error: (event, meta) => emitLog('error', event, meta),
};
const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{8,64}$/;
/**
 * Assigns a correlation ID per HTTP request (`X-Request-Id`) and logs structured
 * completion telemetry without exposing secrets.
 */
export function requestCorrelationMiddleware(req, res, next) {
    const incoming = req.headers['x-request-id'];
    const incomingStr = Array.isArray(incoming) ? incoming[0] : incoming;
    const requestId = incomingStr && SAFE_REQUEST_ID_REGEX.test(incomingStr.trim())
        ? incomingStr.trim()
        : crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    const startedAt = Date.now();
    res.on('finish', () => {
        const durationMs = Date.now() - startedAt;
        if (req.path === '/health' && res.statusCode < 400)
            return;
        logger.info('http_request', {
            requestId,
            method: req.method,
            path: req.originalUrl || req.url,
            statusCode: res.statusCode,
            durationMs,
            userId: req.auth?.sub || undefined,
        });
    });
    next();
}
//# sourceMappingURL=logger.js.map