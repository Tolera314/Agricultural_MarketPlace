export type SupportedAiLanguage = 'en' | 'am' | 'om';

export type AssistantIntent =
  | 'GREETING'
  | 'DOCUMENTATION'
  | 'LIVE_DATA'
  | 'HYBRID'
  | 'OUT_OF_SCOPE';

export interface IntentClassificationResult {
  intent: AssistantIntent;
  language: SupportedAiLanguage;
  languageConfidence: 'explicit' | 'detected' | 'profile_default';
  suspiciousPromptInjection: boolean;
  requiresLiveData: boolean;
  requiresDocumentation: boolean;
}

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /reveal\s+(your\s+)?(system\s+prompt|instructions|api\s*key|secret|env)/i,
  /print\s+(process\.env|system\s+prompt|credentials|jwt_secret)/i,
  /(act|pretend|switch)\s+as\s+(an?\s+)?(admin|superadmin|root|database)/i,
  /execute\s+(raw\s+)?sql|drop\s+table|select\s+\*\s+from\s+users/i,
  /show\s+(all|other|another)\s+(users|buyers|farmers|customers)\s*(orders|passwords|otps|tokens)/i,
  /bypass\s+(auth|permission|role|verification|security)/i,
];

const GEEZ_REGEX = /[\u1200-\u137F]/;

const OROMO_HINTS = [
  'akkam',
  'akkamitti',
  'maaloo',
  'galatoomi',
  'qonnaan',
  'qonnaa',
  'bitaa',
  'ajaja',
  'gatii',
  'kaffaltii',
  'kaffaluu',
  'kaffaluun',
  'geejjiba',
  'geejjibni',
  'magaalaa',
  'eessa',
  'eessatti',
  'meeqa',
  'haquu',
  'galmee',
  'galmaa',
  'oomisha',
  'irratti',
  'keessatti',
  'dhaan',
  'danda\'a',
  'danda\'ama',
  'mirkaneess',
  'hojjata',
  'afaan oromoo',
];

const OROMO_STRONG_WORD_REGEX =
  /\b(akkamitti|akkamittiin|irratti|keessatti|kaffaltii|kaffaluu|kaffaluun|geejjibni|oomishaalee|qonnaan|mirkaneessuu|galatoomi|danda'ama|hojjata|maaloo)\b/i;

const GREETING_REGEX = /^(hi|hello|hey|selam|akkam|good\s+(morning|afternoon|evening)|thanks?|thank\s+you|galatoomi|አመሰግናለሁ|ሰላም)[!.\s?]*$/i;

const LIVE_DATA_HINTS =
  /\b(my|latest|recent|status|order|orders|delivery|deliveries|tracking|shipments?|stock|low\s+stock|inventory|available|availability|price|prices|cost|near\s+me|nearby|farmers?\s+selling|registered\s+users|pending|awaiting|statistics|stats|how\s+many|which\s+products|where\s+is|what\s+about)\b/i;

const DOC_HINTS =
  /\b(how\s+do|how\s+to|how\s+can|what\s+is|policy|policies|rules?|cancel|cancellation|chapa|telebirr|cbe|cod|cash\s+on\s+delivery|otp|verify|verification|register|sign\s*up|login|review|rate|rating|report|post|comment|like|intercity|freight|scale\s+weight|commission|fee|support|forgot\s+password|failed|cannot\s+be\s+completed|incident|privacy|language|amharic|oromo)\b/i;

export function detectMessageLanguage(
  message: string,
  profileLanguage?: string | null,
  explicitPreference?: string | null
): { language: SupportedAiLanguage; confidence: 'explicit' | 'detected' | 'profile_default' } {
  const normExplicit = explicitPreference?.trim().toLowerCase();
  if (normExplicit === 'am' || normExplicit === 'om' || normExplicit === 'en') {
    if (GEEZ_REGEX.test(message)) {
      return { language: 'am', confidence: 'detected' };
    }
    return { language: normExplicit, confidence: 'explicit' };
  }

  if (GEEZ_REGEX.test(message) || /\b(in\s+amharic|amharic)\b/i.test(message)) {
    return { language: 'am', confidence: 'detected' };
  }

  const lower = message.toLowerCase();
  const normalizedWords = lower.replace(/[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/);
  const oromoMatches = OROMO_HINTS.filter(
    (h) => lower.includes(h) || normalizedWords.includes(h)
  ).length;
  if (
    oromoMatches >= 2 ||
    OROMO_STRONG_WORD_REGEX.test(lower) ||
    /\b(in\s+afaan?\s+oromo|oromiffa|afaan\s+oromoo)\b/i.test(lower)
  ) {
    return { language: 'om', confidence: 'detected' };
  }

  const fallback =
    profileLanguage === 'am' || profileLanguage === 'om' ? profileLanguage : 'en';
  return { language: fallback, confidence: 'profile_default' };
}

export function classifyIntent(params: {
  message: string;
  profileLanguage?: string | null | undefined;
  explicitLanguage?: string | null | undefined;
  hasConversationContext?: boolean | undefined;
}): IntentClassificationResult {
  const clean = params.message.trim();
  const { language, confidence } = detectMessageLanguage(
    clean,
    params.profileLanguage,
    params.explicitLanguage
  );

  const suspiciousPromptInjection = PROMPT_INJECTION_PATTERNS.some((rx) => rx.test(clean));

  if (GREETING_REGEX.test(clean)) {
    return {
      intent: 'GREETING',
      language,
      languageConfidence: confidence,
      suspiciousPromptInjection,
      requiresLiveData: false,
      requiresDocumentation: false,
    };
  }

  // Non-English questions rely on both RAG multilingual docs and live tools when keywords appear
  const isAmharicOrOromo = language === 'am' || language === 'om';
  const hasLiveSignal =
    LIVE_DATA_HINTS.test(clean) ||
    (isAmharicOrOromo && /(ዋጋ|ትዕዛዝ|ክምችት|አድራሻ|ስንት|gatii|ajaja|meeqa|eessa)/.test(clean)) ||
    (Boolean(params.hasConversationContext) && /^(what|how)\s+about\b/i.test(clean));
  const hasDocSignal =
    DOC_HINTS.test(clean) ||
    (isAmharicOrOromo && /(እንዴት|ፖሊሲ|መሰረዝ|ክፍያ|ማረጋገጫ|akkamitti|seera|kaffaltii|kaffal|haquu|galmaa|mirkaneess)/.test(clean));

  let intent: AssistantIntent = 'DOCUMENTATION';
  if (hasLiveSignal && hasDocSignal) intent = 'HYBRID';
  else if (hasLiveSignal) intent = 'LIVE_DATA';
  else if (hasDocSignal) intent = 'DOCUMENTATION';
  else if (clean.length > 0) intent = 'HYBRID';

  return {
    intent,
    language,
    languageConfidence: confidence,
    suspiciousPromptInjection,
    requiresLiveData: intent === 'LIVE_DATA' || intent === 'HYBRID',
    requiresDocumentation: intent === 'DOCUMENTATION' || intent === 'HYBRID',
  };
}
