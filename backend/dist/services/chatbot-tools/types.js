export function asOptionalString(value, maxLen = 120) {
    if (typeof value !== 'string')
        return undefined;
    const trimmed = value.trim().slice(0, maxLen);
    return trimmed.length > 0 ? trimmed : undefined;
}
export function asBoundedInt(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n))
        return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
}
export function asBoundedFloat(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n))
        return fallback;
    return Math.max(min, Math.min(max, n));
}
//# sourceMappingURL=types.js.map