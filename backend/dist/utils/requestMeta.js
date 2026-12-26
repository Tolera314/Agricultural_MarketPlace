import { AsyncLocalStorage } from 'node:async_hooks';
const requestMetaStorage = new AsyncLocalStorage();
export function extractRequestMeta(req, correlationId) {
    const forwarded = req.headers['x-forwarded-for'];
    let ipAddress = null;
    if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
        const firstIp = forwarded.split(',')[0]?.trim();
        ipAddress = firstIp ? firstIp.slice(0, 64) : null;
    }
    else if (Array.isArray(forwarded) && forwarded.length > 0) {
        const firstIp = String(forwarded[0] ?? '').split(',')[0]?.trim();
        ipAddress = firstIp ? firstIp.slice(0, 64) : null;
    }
    else if (req.ip) {
        ipAddress = String(req.ip).slice(0, 64);
    }
    else if (req.socket?.remoteAddress) {
        ipAddress = String(req.socket.remoteAddress).slice(0, 64);
    }
    const uaHeader = req.headers['user-agent'];
    const userAgent = typeof uaHeader === 'string' && uaHeader.trim().length > 0
        ? uaHeader.trim().slice(0, 256)
        : null;
    return {
        ipAddress,
        userAgent,
        correlationId: correlationId ?? null,
    };
}
export function runWithRequestMeta(meta, fn) {
    return requestMetaStorage.run(meta, fn);
}
export function getRequestMeta() {
    return requestMetaStorage.getStore() ?? {};
}
//# sourceMappingURL=requestMeta.js.map