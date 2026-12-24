import './env.js';
export type EmbeddingProviderMode = 'local_hybrid' | 'jina' | 'openai_compatible';
export interface AiConfig {
    groqApiKey: string;
    groqModel: string;
    groqTimeoutMs: number;
    groqMaxTokens: number;
    groqTemperature: number;
    embeddingProvider: EmbeddingProviderMode;
    embeddingApiKey: string;
    embeddingModel: string;
    embeddingBaseUrl: string;
    embeddingEndpointUrl: string;
    embeddingDimensions: number;
    chunkSize: number;
    chunkOverlap: number;
    ragTopK: number;
    ragMinScore: number;
    maxConversationHistory: number;
    maxToolIterations: number;
}
export declare function resolveEmbeddingEndpointUrl(rawBaseUrl: string | undefined, provider: EmbeddingProviderMode): string;
export declare function getAiConfig(): AiConfig;
export declare function isGroqConfigured(): boolean;
//# sourceMappingURL=ai.d.ts.map