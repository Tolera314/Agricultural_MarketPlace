/**
 * Computes L2-normalized unit vector.
 */
export declare function normalizeVector(vec: number[]): number[];
export declare function cosineSimilarity(a: readonly number[], b: readonly number[]): number;
export declare function formatPgVectorLiteral(vec: readonly number[]): string;
/**
 * Deterministic multilingual feature-hashing embedding over Latin + Ethiopic/Ge'ez text.
 * Produces L2-normalized fixed-dimension vectors compatible with PostgreSQL pgvector(384).
 */
export declare function computeLocalHybridEmbedding(text: string, dimensions?: number): number[];
export type EmbeddingTask = 'retrieval.passage' | 'retrieval.query';
export declare function __setExternalEmbedderForTesting(fn: ((texts: string[], task: EmbeddingTask) => Promise<number[][]>) | null): void;
/**
 * Generates normalized embedding vectors for one or more texts using the configured provider.
 */
export declare function generateEmbeddings(texts: string[], task?: EmbeddingTask): Promise<number[][]>;
export declare function generateSingleEmbedding(text: string, task?: EmbeddingTask): Promise<number[]>;
//# sourceMappingURL=embedding-service.d.ts.map