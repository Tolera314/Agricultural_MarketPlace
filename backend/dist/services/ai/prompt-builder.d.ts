import type { GroqChatMessage } from './groq-client.js';
import type { RetrievedKnowledgeChunk } from '../knowledge/knowledge-retrieval.js';
import type { AssistantRuntimeContext } from './context-manager.js';
import type { IntentClassificationResult } from './intent-classifier.js';
export declare function buildAssistantMessages(params: {
    userMessage: string;
    runtime: AssistantRuntimeContext;
    intent: IntentClassificationResult;
    knowledgeChunks: RetrievedKnowledgeChunk[];
}): GroqChatMessage[];
//# sourceMappingURL=prompt-builder.d.ts.map