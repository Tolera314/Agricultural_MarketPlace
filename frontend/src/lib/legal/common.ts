import type { TranslationKey } from "../i18n/en";

/**
 * Shared primitives for the AgriMarket legal documents (`/privacy`, `/terms`).
 *
 * Section bodies live in `privacy.ts` and `terms.ts` and must describe behaviour
 * that is actually implemented by the AgriMarket backend (see backend/src/services,
 * backend/src/controllers and backend/prisma/schema.prisma). Do not add claims
 * without re-verifying the corresponding code path - these pages are
 * user-facing legal disclosures.
 *
 * Section headings are localized through the shared i18n dictionaries
 * (`privacy.heading.*` / `terms.heading.*`). The authoritative legal body text is
 * maintained in English; localized banners on the pages disclose this honestly.
 */

export interface LegalSection {
  /** Stable anchor id used for table-of-contents links (`#<id>`). */
  id: string;
  /** Dictionary key resolving to the localized section heading. */
  headingKey: TranslationKey;
  /** Authoritative English body paragraphs. */
  paragraphs: string[];
}

export const LEGAL_DOC_VERSION = "1.0";
export const LEGAL_EFFECTIVE_DATE = "December 23, 2026";
export const LEGAL_LAST_UPDATED = "December 23, 2026";
export const PRIVACY_CONTACT_EMAIL = "privacy@agrimarket.et";
export const SUPPORT_CONTACT_EMAIL = "support@agrimarket.et";
export const SUPPORT_CONTACT_PHONE = "+251 911 22 33 44";
