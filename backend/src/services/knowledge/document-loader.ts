import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AssistantActorRole } from '../chatbot-tools/types.js';

export type ApprovedKnowledgeCategory =
  | 'USER_GUIDE'
  | 'BUYER'
  | 'FARMER'
  | 'DELIVERY'
  | 'ADMIN'
  | 'POLICY'
  | 'FAQ';

export interface ApprovedKnowledgeSource {
  slug: string;
  title: string;
  category: ApprovedKnowledgeCategory;
  language: 'en' | 'am' | 'om';
  version: string;
  relativePath: string;
  allowedRoles?: readonly AssistantActorRole[];
}

/**
 * Curated user-facing Markdown knowledge manifest scoped cleanly to docs/{user-guides,buyer,farmer,delivery,admin,policies,faqs}.
 * Developer/architecture documents (docs/adr/*, docs/figures/*, docs/implementation/*, SRS/SDD, customer_flow)
 * are strictly excluded so internal API routes, schema internals, and engineering notes never surface to platform users.
 */
export const APPROVED_KNOWLEDGE_SOURCES: readonly ApprovedKnowledgeSource[] = [
  {
    slug: 'user-guide-account-getting-started',
    title: 'AgriMarket Account Registration, Sign-In & Verification Guide',
    category: 'USER_GUIDE',
    language: 'en',
    version: '1.1.0',
    relativePath: 'docs/user-guides/getting-started-and-account.md',
  },
  {
    slug: 'buyer-marketplace-guide',
    title: 'AgriMarket Buyer Discovery, Checkout, Tracking & Reviews Guide',
    category: 'BUYER',
    language: 'en',
    version: '1.1.0',
    relativePath: 'docs/buyer/buyer-marketplace-guide.md',
  },
  {
    slug: 'farmer-seller-guide',
    title: 'AgriMarket Farmer Selling, Inventory, Posts & Farm Location Guide',
    category: 'FARMER',
    language: 'en',
    version: '1.1.0',
    relativePath: 'docs/farmer/farmer-seller-guide.md',
  },
  {
    slug: 'delivery-worker-guide',
    title: 'AgriMarket Delivery Worker Dispatch, GPS Tracking & Handover Guide',
    category: 'DELIVERY',
    language: 'en',
    version: '1.1.0',
    relativePath: 'docs/delivery/delivery-worker-guide.md',
  },
  {
    slug: 'admin-operations-guide',
    title: 'AgriMarket Administrator Verification & Moderation Guide',
    category: 'ADMIN',
    language: 'en',
    version: '1.1.0',
    relativePath: 'docs/admin/admin-operations-guide.md',
    allowedRoles: ['ADMIN', 'SUPERADMIN'],
  },
  {
    slug: 'marketplace-payment-transport-policies',
    title: 'AgriMarket Payment, Cancellation, Inter-City Transport & Privacy Policies',
    category: 'POLICY',
    language: 'en',
    version: '1.1.0',
    relativePath: 'docs/policies/marketplace-payment-and-transport-policies.md',
  },
  {
    slug: 'faq-general-en',
    title: 'AgriMarket Frequently Asked Questions (English)',
    category: 'FAQ',
    language: 'en',
    version: '1.1.0',
    relativePath: 'docs/faqs/en/general-faq.md',
  },
  {
    slug: 'faq-general-am',
    title: 'AgriMarket Policies & FAQ (Amharic)',
    category: 'FAQ',
    language: 'am',
    version: '1.1.0',
    relativePath: 'docs/faqs/am/general-faq.md',
  },
  {
    slug: 'faq-general-om',
    title: 'AgriMarket Policies & FAQ (Afaan Oromo)',
    category: 'FAQ',
    language: 'om',
    version: '1.1.0',
    relativePath: 'docs/faqs/om/general-faq.md',
  },
] as const;

export function resolveRepoRoot(): string {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  // backend/src/services/knowledge -> repo root (4 levels up)
  return path.resolve(__dirname, '../../../../');
}

export interface LoadedKnowledgeDocument {
  source: ApprovedKnowledgeSource;
  rawContent: string;
}

/**
 * Safely loads an approved Markdown file while enforcing path containment inside the repository root.
 */
export async function loadApprovedMarkdownDocument(
  source: ApprovedKnowledgeSource,
  repoRoot = resolveRepoRoot()
): Promise<LoadedKnowledgeDocument | null> {
  const docsRoot = path.resolve(repoRoot, 'docs');
  const absPath = path.resolve(repoRoot, source.relativePath);
  const rel = path.relative(docsRoot, absPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Security boundary violation reading outside docs root: ${source.relativePath}`);
  }

  try {
    const rawContent = await fs.readFile(absPath, 'utf8');
    return { source, rawContent };
  } catch {
    return null;
  }
}
