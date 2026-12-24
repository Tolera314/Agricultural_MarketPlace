import { type SupportedAiLanguage } from './intent-classifier.js';
import { type KnowledgeSourceReference } from '../knowledge/knowledge-retrieval.js';
import type { AssistantActorRole } from '../chatbot-tools/types.js';
export interface AssistantTurnInput {
    authUserId?: string | null | undefined;
    authRole?: string | null | undefined;
    message: string;
    conversationId?: string | null | undefined;
    language?: SupportedAiLanguage | undefined;
}
export interface AssistantTurnResult {
    conversationId: string | null;
    messageId: string | null;
    reply: string;
    language: SupportedAiLanguage;
    intent: string;
    role: AssistantActorRole;
    toolsUsed: string[];
    sourceReferences: KnowledgeSourceReference[];
    retrievedAt?: string | undefined;
    model: string;
    createdAt: string;
}
export declare function getSuggestedQuestions(role: AssistantActorRole, language: SupportedAiLanguage): string[];
export declare function runAssistantTurn(input: AssistantTurnInput): Promise<AssistantTurnResult>;
export interface StreamEventCallbacks {
    onMeta: (meta: {
        conversationId: string | null;
        language: SupportedAiLanguage;
        intent: string;
        role: AssistantActorRole;
        toolsUsed: string[];
        sourceReferences: KnowledgeSourceReference[];
        retrievedAt?: string | undefined;
    }) => void;
    onToken: (token: string) => void;
    onDone: (final: AssistantTurnResult) => void;
}
/**
 * Streams assistant answer tokens cleanly over SSE after tool-calling & RAG resolution complete.
 */
export declare function streamAssistantTurn(input: AssistantTurnInput, callbacks: StreamEventCallbacks): Promise<AssistantTurnResult>;
//# sourceMappingURL=ai-orchestrator.d.ts.map