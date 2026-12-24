import type { AssistantActorRole } from '../chatbot-tools/types.js';
export interface RetrievedKnowledgeChunk {
    id: string;
    documentId: string;
    title: string;
    sectionHeading: string | null;
    category: string;
    language: string;
    version: string;
    sourceReference: string;
    content: string;
    score: number;
}
export interface KnowledgeSourceReference {
    title: string;
    sectionHeading: string | null;
    sourceReference: string;
    language: string;
    version: string;
    score: number;
}
export interface KnowledgeSearchResult {
    chunks: RetrievedKnowledgeChunk[];
    sourceReferences: KnowledgeSourceReference[];
    searchMode: 'pgvector_hybrid' | 'fts_cosine_hybrid';
    fromCache: boolean;
}
export declare function resetRetrievalCachesForTests(): void;
/**
 * Runtime semantic + FTS retriever over ONLY approved, active KnowledgeDocuments.
 * Strict separation from ingestion; never executes dynamic SQL built from user input.
 */
export declare function retrieveKnowledge(params: {
    query: string;
    language?: 'en' | 'am' | 'om';
    role?: AssistantActorRole | undefined;
    topK?: number;
    minScore?: number;
    category?: string;
}): Promise<KnowledgeSearchResult>;
//# sourceMappingURL=knowledge-retrieval.d.ts.map