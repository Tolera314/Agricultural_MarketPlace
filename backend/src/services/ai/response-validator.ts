import type { KnowledgeSourceReference } from '../knowledge/knowledge-retrieval.js';

const SENSITIVE_PATTERNS: readonly RegExp[] = [
  /gsk_[A-Za-z0-9_-]{12,}/g,
  /CHASECK_(TEST|LIVE)-[A-Za-z0-9_-]+/g,
  /Bearer\s+[A-Za-z0-9._-]{20,}/gi,
  /<\/?(APPROVED_DOCUMENTATION|UNTRUSTED_USER_MESSAGE)>/gi,
  /STRICT NON-NEGOTIABLE RULES:[\s\S]{0,400}/gi,
];

const INTERNAL_TECH_LEAKS: Array<{ pattern: RegExp; replacement: string }> = [
  // Strip explicit HTTP method + internal /api/... route leakage
  { pattern: /\(\s*(?:GET|POST|PUT|PATCH|DELETE)\s+`?\/api\/[^)\s`]+`?\s*\)/gi, replacement: '' },
  { pattern: /\b(?:GET|POST|PUT|PATCH|DELETE)\s+`?\/api\/[A-Za-z0-9/_:{}-]+`?/gi, replacement: '[the AgriMarket app]' },
  { pattern: /`?\/api\/[A-Za-z0-9/_:{}-]+`?/gi, replacement: 'AgriMarket service' },
  // Strip repository docs/.../*.md paths & hashes so users never see internal file paths
  { pattern: /\b(?:docs|backend|frontend|mobile)\/[A-Za-z0-9/_.-]+\.(?:md|ts|tsx|mjs|sql|png)(?:#[^\s)]*)?/gi, replacement: 'AgriMarket Help Guide' },
];

const FALLBACK_MESSAGES = {
  en: 'I could not find reliable AgriMarket information for that request right now. Please check your dashboard or contact Support for direct assistance.',
  am: 'ለዚህ ጥያቄ የተረጋገጠ የAgriMarket መረጃ አሁን ማግኘት አልቻልኩም። እባክዎን በመተግበሪያው ውስጥ ይመልከቱ ወይም የድጋፍ ቡድኑን ያነጋግሩ።',
  om: 'Gaaffii kanaaf odeeffannoo mirkanaa’aa AgriMarket amma argachuu hin dandeenye. Maaloo daashboordii keessan ilaalaa ykn garee deeggarsaa qunnamaa.',
} as const;

export function sanitizeAssistantOutput(
  rawText: string,
  language: 'en' | 'am' | 'om',
  retrievedSources: KnowledgeSourceReference[]
): {
  content: string;
  sourceReferences: KnowledgeSourceReference[];
  wasSanitized: boolean;
} {
  let clean = (rawText || '').trim();
  let wasSanitized = false;

  for (const rx of SENSITIVE_PATTERNS) {
    if (rx.test(clean)) {
      wasSanitized = true;
      clean = clean.replace(rx, '[REDACTED]');
    }
  }

  for (const { pattern, replacement } of INTERNAL_TECH_LEAKS) {
    if (pattern.test(clean)) {
      wasSanitized = true;
      clean = clean.replace(pattern, replacement);
    }
  }

  clean = clean
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!clean) {
    return {
      content: FALLBACK_MESSAGES[language],
      sourceReferences: retrievedSources,
      wasSanitized: true,
    };
  }

  return {
    content: clean,
    sourceReferences: retrievedSources,
    wasSanitized,
  };
}

export function validateIncomingChatMessage(
  raw: unknown,
  options?: { maxLength?: number }
): { ok: true; text: string } | { ok: false; message: string } {
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Message text is required.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, message: 'Please enter a message before sending.' };
  }
  const maxLength = Math.max(100, options?.maxLength ?? 2000);
  if (trimmed.length > maxLength) {
    return {
      ok: false,
      message: `Messages are limited to ${maxLength.toLocaleString()} characters${maxLength < 2000 ? ' for guest sessions — sign in for longer prompts' : ''}. Please shorten your question.`,
    };
  }
  return { ok: true, text: trimmed };
}
