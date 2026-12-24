import type { AssistantActorRole } from '../chatbot-tools/types.js';
export type ApprovedKnowledgeCategory = 'USER_GUIDE' | 'BUYER' | 'FARMER' | 'DELIVERY' | 'ADMIN' | 'POLICY' | 'FAQ';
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
export declare const APPROVED_KNOWLEDGE_SOURCES: readonly ApprovedKnowledgeSource[];
export declare function resolveRepoRoot(): string;
export interface LoadedKnowledgeDocument {
    source: ApprovedKnowledgeSource;
    rawContent: string;
}
/**
 * Safely loads an approved Markdown file while enforcing path containment inside the repository root.
 */
export declare function loadApprovedMarkdownDocument(source: ApprovedKnowledgeSource, repoRoot?: string): Promise<LoadedKnowledgeDocument | null>;
//# sourceMappingURL=document-loader.d.ts.map