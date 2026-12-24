import type { KnowledgeSourceReference } from '../knowledge/knowledge-retrieval.js';
export declare function sanitizeAssistantOutput(rawText: string, language: 'en' | 'am' | 'om', retrievedSources: KnowledgeSourceReference[]): {
    content: string;
    sourceReferences: KnowledgeSourceReference[];
    wasSanitized: boolean;
};
export declare function validateIncomingChatMessage(raw: unknown, options?: {
    maxLength?: number;
}): {
    ok: true;
    text: string;
} | {
    ok: false;
    message: string;
};
//# sourceMappingURL=response-validator.d.ts.map