import type { ToolActorContext } from '../chatbot-tools/types.js';
import type { SupportedAiLanguage } from './intent-classifier.js';
export interface ConversationTurn {
    role: 'user' | 'assistant';
    content: string;
    createdAt: Date;
}
export interface AssistantRuntimeContext {
    actor: ToolActorContext;
    userFullName: string | null;
    defaultCity: string | null;
    carriedLocation: string | null;
    carriedProduct: string | null;
    history: ConversationTurn[];
}
export declare function extractCarriedContextFromHistory(turns: Array<{
    role: string;
    content: string;
}>): {
    carriedLocation: string | null;
    carriedProduct: string | null;
};
export declare function resolveAssistantContext(params: {
    authUserId?: string | null | undefined;
    authRole?: string | null | undefined;
    conversationId?: string | null | undefined;
    requestedLanguage?: SupportedAiLanguage | undefined;
}): Promise<AssistantRuntimeContext>;
//# sourceMappingURL=context-manager.d.ts.map