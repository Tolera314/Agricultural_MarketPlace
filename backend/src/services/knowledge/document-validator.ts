export type KnowledgeValidationErrorCode =
  | 'EXCLUDED_TECHNICAL_DOC'
  | 'INTERNAL_SECRET_OR_API_LEAK'
  | 'UNAPPROVED_DOCUMENT'
  | 'INVALID_CONTENT'
  | 'UNSUPPORTED_LANGUAGE';

export type DocumentValidationResult =
  | { ok: true }
  | { ok: false; code: KnowledgeValidationErrorCode; reason: string };

const EXCLUDED_SOURCE_PATTERNS: readonly RegExp[] = [
  /^docs\/adr\//i,
  /^docs\/figures\//i,
  /^docs\/implementation\//i,
  /^docs\/prompt\//i,
  /Software_Requirements_Specification/i,
  /Software_Design_Description/i,
  /GEOLOCATION_AND_TRACKING\.md$/i,
  /GEOLOCATION_AUDIT_REPORT\.md$/i,
  /AI_ASSISTANT_GUIDE\.md$/i,
  /AGRIMARKET_MOBILE_DEVELOPMENT_REPORT\.md$/i,
  /INTERCITY_BULK_LOGISTICS_PLAN\.md$/i,
  /MOBILE_DASHBOARD_PARITY\.md$/i,
  /SYSTEM_AUDIT_REPORT\.md$/i,
  /customer_flow\.md$/i,
  /^docs\/(ai|location|post)\.md$/i,
  /\.png$|\.jpg$|\.jpeg$|\.webp$|\.gif$|\.svg$/i,
];

const INTERNAL_LEAK_PATTERNS: readonly RegExp[] = [
  /\b(GET|POST|PUT|PATCH|DELETE)\s+\/api\/[A-Za-z0-9/_:-]+/i,
  /`\/api\/[A-Za-z0-9/_:-]+`/i,
  /gsk_[A-Za-z0-9_-]{10,}/,
  /CHASECK_(TEST|LIVE)-[A-Za-z0-9_-]+/,
  /\b(GROQ_API_KEY|AI_EMBEDDING_API_KEY|JWT_SECRET|DATABASE_URL|SMTP_PASS)\b/,
  /\b(DROP\s+TABLE|ALTER\s+TABLE|SELECT\s+\*\s+FROM\s+users)\b/i,
];

/**
 * Security & quality validation gate executed before any knowledge document is chunked or embedded.
 * Ensures internal technical specs (adr/, figures/, SRS/SDD, developer API docs), secrets,
 * or raw HTTP endpoint documentation cannot enter the user-facing RAG vector store.
 */
export function validateKnowledgeDocument(params: {
  sourcePath: string;
  title: string;
  language: string;
  rawContent: string;
  isApproved?: boolean | undefined;
}): DocumentValidationResult {
  if (params.isApproved === false) {
    return {
      ok: false,
      code: 'UNAPPROVED_DOCUMENT',
      reason: 'Document is not approved for AI assistant indexing.',
    };
  }

  const normalizedPath = params.sourcePath.replace(/\\/g, '/').trim();
  for (const pattern of EXCLUDED_SOURCE_PATTERNS) {
    if (pattern.test(normalizedPath)) {
      return {
        ok: false,
        code: 'EXCLUDED_TECHNICAL_DOC',
        reason: `Excluded internal technical/architecture path from user RAG: ${normalizedPath}`,
      };
    }
  }

  if (params.language !== 'en' && params.language !== 'am' && params.language !== 'om') {
    return {
      ok: false,
      code: 'UNSUPPORTED_LANGUAGE',
      reason: `Unsupported document language "${params.language}". Allowed: en, am, om.`,
    };
  }

  const clean = (params.rawContent || '').trim();
  if (clean.length < 20 || (params.title || '').trim().length < 2) {
    return {
      ok: false,
      code: 'INVALID_CONTENT',
      reason: 'Knowledge document must contain meaningful content and a valid title.',
    };
  }

  for (const rx of INTERNAL_LEAK_PATTERNS) {
    if (rx.test(clean)) {
      return {
        ok: false,
        code: 'INTERNAL_SECRET_OR_API_LEAK',
        reason:
          'Rejected knowledge document because it contains internal API endpoint signatures, credentials, or SQL statements.',
      };
    }
  }

  return { ok: true };
}
