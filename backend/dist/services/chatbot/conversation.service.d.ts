import type { KnowledgeSourceReference } from '../knowledge/knowledge-retrieval.js';
export declare const conversationService: {
    createConversation(params: {
        userId: string;
        title?: string | undefined;
        language?: string | undefined;
        roleSnapshot?: string | undefined;
    }): Promise<{
        id: string;
        createdAt: Date;
        updatedAt: Date;
        lastMessageAt: Date;
        title: string;
        language: string;
    }>;
    listConversations(userId: string, page?: number, limit?: number): Promise<{
        conversations: {
            id: string;
            title: string;
            language: string;
            lastMessageAt: Date;
            createdAt: Date;
            messageCount: number;
            lastMessagePreview: string | null;
        }[];
        total: number;
        page: number;
        limit: number;
    }>;
    getConversationMessages(params: {
        conversationId: string;
        userId: string;
        limit?: number | undefined;
        cursor?: string | undefined;
    }): Promise<{
        conversation: {
            id: string;
            title: string;
            language: string;
            lastMessageAt: Date;
            createdAt: Date;
        };
        messages: {
            id: string;
            createdAt: Date;
            role: import("@prisma/client").$Enums.AiChatMessageRole;
            content: string;
            metadata: import("@prisma/client/runtime/client").JsonValue;
            language: string;
            sourceReferences: import("@prisma/client/runtime/client").JsonValue;
            toolsUsed: string[];
        }[];
        nextCursor: string | null;
    }>;
    renameConversation(conversationId: string, userId: string, title: string): Promise<{
        id: string;
        updatedAt: Date;
        lastMessageAt: Date;
        title: string;
        language: string;
    }>;
    deleteConversation(conversationId: string, userId: string): Promise<{
        deleted: boolean;
        conversationId: string;
    }>;
    appendExchange(params: {
        conversationId?: string | null | undefined;
        userId: string;
        roleSnapshot?: string | undefined;
        language: string;
        userContent: string;
        assistantContent: string;
        sourceReferences: KnowledgeSourceReference[];
        toolsUsed: string[];
        retrievedAt?: string | undefined;
    }): Promise<{
        conversationId: string;
        userMessage: {
            id: string;
            createdAt: Date;
            role: import("@prisma/client").$Enums.AiChatMessageRole;
            content: string;
        };
        assistantMessage: {
            id: string;
            createdAt: Date;
            role: import("@prisma/client").$Enums.AiChatMessageRole;
            content: string;
            metadata: import("@prisma/client/runtime/client").JsonValue;
            language: string;
            sourceReferences: import("@prisma/client/runtime/client").JsonValue;
            toolsUsed: string[];
        };
    }>;
};
//# sourceMappingURL=conversation.service.d.ts.map