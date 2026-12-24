export declare const KNOWLEDGE_CACHE_EPOCH_KEY = "ai:knowledge:epoch";
export declare function buildKnowledgeVersionSeed(params: {
    title: string;
    category: string;
    language: string;
    version: string;
    sourcePath: string;
    allowedRoles?: readonly string[] | undefined;
}): string;
/**
 * Computes a version fingerprint combining normalized content + model/chunking configuration.
 * Ensures modifying docs, changing the embedding model, or updating chunking triggers re-indexing.
 */
export declare function computeDocumentFingerprint(normalizedText: string, meta: {
    title: string;
    category: string;
    language: string;
    version: string;
    sourcePath: string;
    allowedRoles?: readonly string[] | undefined;
}): string;
export declare function bumpKnowledgeCacheEpoch(): Promise<void>;
/**
 * Excludes or deletes documents that were rejected, missing, or retired from the approved catalog.
 */
export declare function removeRetiredOrUnapprovedDocs(activeSlugs: string[]): Promise<number>;
//# sourceMappingURL=knowledge-versioning.d.ts.map