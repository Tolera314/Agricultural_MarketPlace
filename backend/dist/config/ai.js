import './env.js';
function parsePositiveInt(raw, fallback, min = 1, max = 120_000) {
    const n = Number(raw);
    if (!Number.isFinite(n))
        return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
}
function parseBoundedFloat(raw, fallback, min = 0, max = 2) {
    const n = Number(raw);
    if (!Number.isFinite(n))
        return fallback;
    return Math.max(min, Math.min(max, n));
}
export function resolveEmbeddingEndpointUrl(rawBaseUrl, provider) {
    const fallback = provider === 'jina' ? 'https://api.jina.ai/v1/embeddings' : 'https://api.openai.com/v1/embeddings';
    const cleaned = (rawBaseUrl || '').trim().replace(/\/+$/, '');
    if (!cleaned)
        return fallback;
    return cleaned.endsWith('/embeddings') ? cleaned : `${cleaned}/embeddings`;
}
export function getAiConfig() {
    const rawProvider = String(process.env.AI_EMBEDDING_PROVIDER || 'local_hybrid').trim().toLowerCase();
    const hasEmbeddingKey = Boolean(process.env.AI_EMBEDDING_API_KEY?.trim());
    const embeddingProvider = rawProvider === 'jina' && hasEmbeddingKey
        ? 'jina'
        : rawProvider === 'openai_compatible' && hasEmbeddingKey
            ? 'openai_compatible'
            : 'local_hybrid';
    const defaultModel = embeddingProvider === 'jina' ? 'jina-embeddings-v5-text-small' : 'text-embedding-3-small';
    const endpointUrl = resolveEmbeddingEndpointUrl(process.env.AI_EMBEDDING_BASE_URL, embeddingProvider);
    const baseUrl = endpointUrl.replace(/\/embeddings$/, '');
    return {
        groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
        groqModel: (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim() || 'llama-3.3-70b-versatile',
        groqTimeoutMs: parsePositiveInt(process.env.GROQ_TIMEOUT_MS, 25_000, 3_000, 60_000),
        groqMaxTokens: parsePositiveInt(process.env.GROQ_MAX_TOKENS, 1024, 128, 8192),
        groqTemperature: parseBoundedFloat(process.env.GROQ_TEMPERATURE, 0.2, 0, 1.5),
        embeddingProvider,
        embeddingApiKey: (process.env.AI_EMBEDDING_API_KEY || '').trim(),
        embeddingModel: (process.env.AI_EMBEDDING_MODEL || defaultModel).trim() || defaultModel,
        embeddingBaseUrl: baseUrl,
        embeddingEndpointUrl: endpointUrl,
        embeddingDimensions: parsePositiveInt(process.env.AI_EMBEDDING_DIMENSIONS, 384, 64, 1536),
        chunkSize: parsePositiveInt(process.env.AI_KNOWLEDGE_CHUNK_SIZE, 900, 250, 3000),
        chunkOverlap: parsePositiveInt(process.env.AI_KNOWLEDGE_CHUNK_OVERLAP, 150, 0, 600),
        ragTopK: parsePositiveInt(process.env.AI_RAG_TOP_K, 5, 1, 12),
        ragMinScore: parseBoundedFloat(process.env.AI_RAG_MIN_SCORE, 0.18, 0.01, 1),
        maxConversationHistory: 10,
        maxToolIterations: 3,
    };
}
export function isGroqConfigured() {
    return Boolean(getAiConfig().groqApiKey);
}
//# sourceMappingURL=ai.js.map