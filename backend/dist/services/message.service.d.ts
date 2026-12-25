export interface ParticipantInfo {
    id: string;
    fullName: string;
    phone?: string | null;
    avatarUrl?: string | null;
    farmName?: string | null;
    role: string;
    isVerified?: boolean;
}
export declare class MessageService {
    /**
     * Resolves a target farmer ID (handles either User.id or FarmerProfile.id)
     */
    private static resolveFarmerUserId;
    /**
     * Starts a new conversation or retrieves the existing one between a Buyer and a Farmer
     */
    static startOrGetConversation(buyerId: string, farmerIdentifier: string, initialMessage?: string): Promise<{
        buyer: {
            id: string;
            phone: string | null;
            fullName: string;
            role: import("@prisma/client").$Enums.Role;
            userProfile: {
                avatarUrl: string | null;
            } | null;
        };
        farmer: {
            id: string;
            phone: string | null;
            fullName: string;
            role: import("@prisma/client").$Enums.Role;
            userProfile: {
                avatarUrl: string | null;
            } | null;
            farmerProfile: {
                id: string;
                verificationStatus: import("@prisma/client").$Enums.VerificationStatus;
                farmName: string;
            } | null;
        };
    } & {
        id: string;
        createdAt: Date;
        updatedAt: Date;
        buyerId: string;
        farmerId: string;
        lastMessageText: string | null;
        lastMessageAt: Date | null;
    }>;
    /**
     * Retrieves all conversations for the authenticated user (Buyer or Farmer)
     */
    static getConversations(userId: string): Promise<{
        id: string;
        buyerId: string;
        farmerId: string;
        partnerId: string;
        partnerName: string;
        partnerRole: import("@prisma/client").$Enums.Role;
        partnerPhone: string | null;
        partnerAvatarUrl: string | null;
        partnerFarmName: string | undefined;
        partnerVerificationStatus: import("@prisma/client").$Enums.VerificationStatus | undefined;
        lastMessageText: string | null;
        lastMessageAt: Date;
        unreadCount: number;
    }[]>;
    /**
     * Retrieves conversation details and message history (supports cursor `before` pagination and `after` delta sync)
     */
    static getConversationMessages(conversationId: string, userId: string, role: string, options?: {
        limit?: number;
        before?: string;
        after?: string;
    }): Promise<{
        conversation: {
            id: string;
            buyerId: string;
            farmerId: string;
            partnerId: string;
            partnerName: string;
            partnerPhone: string | null;
            partnerAvatarUrl: string | null;
            partnerFarmName: string | undefined;
            partnerVerificationStatus: import("@prisma/client").$Enums.VerificationStatus | undefined;
            createdAt: Date;
        };
        messages: any[];
        pagination: {
            hasMoreOlder: boolean;
            nextBeforeCursor: string | null;
            syncedAt: string;
        };
    }>;
    /**
     * Sends a message within a conversation (idempotent when clientMessageId is supplied)
     */
    static sendMessage(conversationId: string, senderId: string, content: string, options?: {
        clientMessageId?: string;
    }): Promise<any>;
    /**
     * Marks unread messages in a conversation as read
     */
    static markAsRead(conversationId: string, userId: string): Promise<{
        readCount: number;
    }>;
}
//# sourceMappingURL=message.service.d.ts.map