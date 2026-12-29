export function rewriteSetCookieForFirstParty(rawCookie: string, isHttps: boolean): string {
  const parts = rawCookie
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return rawCookie;

  const [nameValue, ...attrs] = parts;
  const keptAttrs: string[] = [];
  let hasPath = false;
  let hasSameSite = false;

  for (const attr of attrs) {
    const lower = attr.toLowerCase();
    if (lower.startsWith('domain=')) {
      // Strip upstream backend domain so cookie binds first-party to the frontend host
      continue;
    }
    if (lower === 'secure') {
      continue;
    }
    if (lower.startsWith('samesite=')) {
      hasSameSite = true;
      keptAttrs.push('SameSite=Lax');
      continue;
    }
    if (lower.startsWith('path=')) {
      hasPath = true;
    }
    keptAttrs.push(attr);
  }

  if (!hasPath) keptAttrs.push('Path=/');
  if (!hasSameSite) keptAttrs.push('SameSite=Lax');
  if (isHttps) keptAttrs.push('Secure');

  return [nameValue, ...keptAttrs].join('; ');
}

export function extractSetCookies(headers: Headers): string[] {
  if (typeof (headers as any).getSetCookie === 'function') {
    return (headers as any).getSetCookie() as string[];
  }
  const combined = headers.get('set-cookie');
  if (!combined) return [];
  // Split only at cookie boundaries (comma followed by `<token>=`) so Expires dates aren't broken
  return combined.split(/,(?=\s*[A-Za-z0-9!#$%&'*+.^_`|~-]+=)/).map((s) => s.trim());
}
