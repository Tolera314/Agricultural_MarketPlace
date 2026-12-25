import type { AssistantActorRole } from '../chatbot-tools/types.js';
import { APPROVED_KNOWLEDGE_SOURCES, resolveRepoRoot, type ApprovedKnowledgeSource } from './document-loader.js';
import { bumpKnowledgeCacheEpoch, KNOWLEDGE_CACHE_EPOCH_KEY } from './knowledge-versioning.js';
export { APPROVED_KNOWLEDGE_SOURCES, resolveRepoRoot, KNOWLEDGE_CACHE_EPOCH_KEY, bumpKnowledgeCacheEpoch, };
export type { ApprovedKnowledgeSource };
export interface IngestionDocumentResult {
    slug: string;
    status: 'indexed' | 'skipped_unchanged' | 'missing_file' | 'rejected';
    chunkCount: number;
    version: string;
    contentHash?: string;
    reason?: string;
}
export interface IngestionSummary {
    totalSources: number;
    indexedCount: number;
    skippedCount: number;
    removedStaleCount: number;
    rejectedCount: number;
    pgvectorEnabled: boolean;
    results: IngestionDocumentResult[];
}
export declare function detectPgVectorExtension(): Promise<boolean>;
/**
 * Validates and ingests a single approved knowledge document inside a transaction:
 * - Rejects unapproved/excluded/internal documents and removes prior chunks if rejected
 * - Skips unchanged content + model/chunk config via SHA-256 fingerprint
 * - Replaces chunks transactionally when modified or when embedding model changes
 * - Populates pgvector(384) HNSW column in small batches to avoid Neon timeouts
 */
export declare function ingestSingleApprovedDocument(params: {
    slug: string;
    title: string;
    category: string;
    language: 'en' | 'am' | 'om';
    version: string;
    sourcePath: string;
    rawContent: string;
    allowedRoles?: readonly AssistantActorRole[] | undefined;
    isApproved?: boolean | undefined;
    indexedById?: string | undefined;
    forceReindex?: boolean | undefined;
    pgvectorAvailable?: boolean | undefined;
}): Promise<IngestionDocumentResult>;
/**
 * Full repository knowledge synchronization pipeline:
 * - Loads curated docs/{user-guides,buyer,farmer,delivery,admin,policies,faqs}/*.md
 * - Validates and excludes unapproved/technical files
 * - Skips unchanged content + model versions via fingerprint hash
 * - Removes retired, deleted, or rejected DB documents no longer in the approved catalog
 */
export declare function ingestApprovedKnowledgeBase(options?: {
    indexedById?: string | undefined;
    forceReindex?: boolean | undefined;
    repoRoot?: string | undefined;
}): Promise<IngestionSummary>;
//# sourceMappingURL=knowledge-ingestion.d.ts.map