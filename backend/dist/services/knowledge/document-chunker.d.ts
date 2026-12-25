export interface DocumentChunk {
    chunkIndex: number;
    title: string;
    sectionHeading: string;
    sourceReference: string;
    content: string;
    tokenCount: number;
}
export declare function normalizeDocumentText(raw: string): string;
export declare function computeContentHash(normalizedText: string, metadataSeed?: string): string;
export declare function estimateTokenCount(text: string): number;
/**
 * Chunks an approved knowledge document into normalized semantic passages with metadata.
 */
export declare function chunkKnowledgeDocument(params: {
    title: string;
    sourcePath: string;
    rawText: string;
    chunkSize?: number;
    chunkOverlap?: number;
}): DocumentChunk[];
//# sourceMappingURL=document-chunker.d.ts.map