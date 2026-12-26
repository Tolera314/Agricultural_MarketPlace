import prisma from '../config/prisma.js';
import { ValidationError, NotFoundError, ForbiddenError, BusinessRuleError } from '../utils/errors.js';
import { emitChatMessage, emitChatStatus, emitUserNotification } from '../socket.js';
const CLIENT_IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const MAX_IDEMPOTENCY_ENTRIES = 2000;
const clientMessageCache = new Map();
function getCachedIdempotentMessage(cacheKey) {
    const entry = clientMessageCache.get(cacheKey);
    if (!entry)
        return null;
    if (entry.expiresAt <= Date.now()) {
        clientMessageCache.delete(cacheKey);
        return null;
    }
    return entry.message;
}
function setCachedIdempotentMessage(cacheKey, message) {
    if (clientMessageCache.size >= MAX_IDEMPOTENCY_ENTRIES) {
        const oldestKey = clientMessageCache.keys().next().value;
        if (oldestKey)
            clientMessageCache.delete(oldestKey);
    }
    clientMessageCache.set(cacheKey, {
        message,
        expiresAt: Date.now() + CLIENT_IDEMPOTENCY_TTL_MS,
    });
}
export class MessageService {
    /**
     * Resolves a target farmer ID (handles either User.id or FarmerProfile.id)
     */
    static async resolveFarmerUserId(targetId) {
        // 1. Direct user check
        const user = await prisma.user.findUnique({
            where: { id: targetId },
            include: { farmerProfile: true },
        });
        if (user && (user.role === 'FARMER' || user.farmerProfile)) {
            return user.id;
        }
        // 2. Farmer profile ID check
        const profile = await prisma.farmerProfile.findUnique({
            where: { id: targetId },
        });
        if (profile) {
            return profile.userId;
        }
        throw new NotFoundError('Farmer account', 'NOT_FOUND', 'farmerId');
    }
    /**
     * Starts a new conversation or retrieves the existing one between a Buyer and a Farmer
     */
    static async startOrGetConversation(buyerId, farmerIdentifier, initialMessage) {
        if (buyerId === farmerIdentifier) {
            throw new BusinessRuleError('You cannot initiate a conversation with yourself.', 'SELF_MESSAGING_DISALLOWED', 'target');
        }
        const farmerId = await this.resolveFarmerUserId(farmerIdentifier);
        if (buyerId === farmerId) {
            throw new BusinessRuleError('You cannot initiate a conversation with yourself.', 'SELF_MESSAGING_DISALLOWED', 'target');
        }
        // Verify buyer exists and has BUYER role
        const buyer = await prisma.user.findUnique({
            where: { id: buyerId },
            include: { userProfile: true },
        });
        if (!buyer) {
            throw new NotFoundError('User account', 'NOT_FOUND', 'auth');
        }
        if (buyer.role !== 'BUYER') {
            throw new ForbiddenError('Only buyer accounts can initiate direct conversations with farmers.', 'BUYER_ROLE_REQUIRED');
        }
        const participantInclude = {
            buyer: {
                select: {
                    id: true,
                    fullName: true,
                    phone: true,
                    role: true,
                    userProfile: { select: { avatarUrl: true } },
                },
            },
            farmer: {
                select: {
                    id: true,
                    fullName: true,
                    phone: true,
                    role: true,
                    userProfile: { select: { avatarUrl: true } },
                    farmerProfile: { select: { id: true, farmName: true, verificationStatus: true } },
                },
            },
        };
        // Look for existing conversation
        let conversation = await prisma.conversation.findUnique({
            where: {
                buyerId_farmerId: {
                    buyerId,
                    farmerId,
                },
            },
            include: participantInclude,
        });
        if (!conversation) {
            try {
                conversation = await prisma.conversation.create({
                    data: {
                        buyerId,
                        farmerId,
                        lastMessageText: initialMessage ? initialMessage.trim().slice(0, 100) : null,
                        lastMessageAt: new Date(),
                    },
                    include: participantInclude,
                });
            }
            catch (err) {
                // Recover gracefully from concurrent P2002 creation race
                if (err?.code === 'P2002') {
                    conversation = await prisma.conversation.findUnique({
                        where: {
                            buyerId_farmerId: {
                                buyerId,
                                farmerId,
                            },
                        },
                        include: participantInclude,
                    });
                }
                if (!conversation) {
                    throw err;
                }
            }
        }
        // If an initial message was supplied, persist it
        if (initialMessage && initialMessage.trim().length > 0) {
            const trimmed = initialMessage.trim().slice(0, 2000);
            await prisma.chatMessage.create({
                data: {
                    conversationId: conversation.id,
                    senderId: buyerId,
                    content: trimmed,
                },
            });
            await prisma.conversation.update({
                where: { id: conversation.id },
                data: {
                    lastMessageText: trimmed.slice(0, 100),
                    lastMessageAt: new Date(),
                },
            });
            // Notify farmer
            await prisma.notification.create({
                data: {
                    userId: farmerId,
                    title: `New message from ${buyer.fullName}`,
                    message: trimmed.length > 80 ? `${trimmed.slice(0, 80)}...` : trimmed,
                    type: 'DIRECT_MESSAGE',
                    channel: 'IN_APP',
                    status: 'SENT',
                    sentAt: new Date(),
                    metadata: {
                        conversationId: conversation.id,
                        buyerId,
                        actionPath: `/shared/messages/${conversation.id}`,
                    },
                },
            }).catch((err) => console.warn('[Message Notification Error]', err));
        }
        return conversation;
    }
    /**
     * Retrieves all conversations for the authenticated user (Buyer or Farmer)
     */
    static async getConversations(userId) {
        const rawConversations = await prisma.conversation.findMany({
            where: {
                OR: [{ buyerId: userId }, { farmerId: userId }],
            },
            orderBy: { lastMessageAt: 'desc' },
            include: {
                buyer: {
                    select: {
                        id: true,
                        fullName: true,
                        phone: true,
                        role: true,
                        userProfile: { select: { avatarUrl: true } },
                    },
                },
                farmer: {
                    select: {
                        id: true,
                        fullName: true,
                        phone: true,
                        role: true,
                        userProfile: { select: { avatarUrl: true } },
                        farmerProfile: { select: { id: true, farmName: true, verificationStatus: true } },
                    },
                },
                messages: {
                    take: 1,
                    orderBy: { createdAt: 'desc' },
                    select: {
                        id: true,
                        content: true,
                        createdAt: true,
                        senderId: true,
                        isRead: true,
                    },
                },
            },
        });
        if (rawConversations.length === 0)
            return [];
        // Single batch query for unread counts instead of N+1 count queries
        const convIds = rawConversations.map((c) => c.id);
        const unreadGroups = await prisma.chatMessage.groupBy({
            by: ['conversationId'],
            where: {
                conversationId: { in: convIds },
                senderId: { not: userId },
                isRead: false,
            },
            _count: { _all: true },
        });
        const unreadMap = new Map();
        for (const grp of unreadGroups) {
            unreadMap.set(grp.conversationId, grp._count._all);
        }
        const formatted = rawConversations.map((c) => {
            const isBuyer = c.buyerId === userId;
            const partner = isBuyer ? c.farmer : c.buyer;
            const partnerFarmName = isBuyer ? c.farmer.farmerProfile?.farmName || c.farmer.fullName : undefined;
            return {
                id: c.id,
                buyerId: c.buyerId,
                farmerId: c.farmerId,
                partnerId: partner.id,
                partnerName: partner.fullName,
                partnerRole: partner.role,
                partnerPhone: partner.phone,
                partnerAvatarUrl: partner.userProfile?.avatarUrl || null,
                partnerFarmName,
                partnerVerificationStatus: isBuyer ? c.farmer.farmerProfile?.verificationStatus : undefined,
                lastMessageText: c.lastMessageText || (c.messages[0]?.content ?? null),
                lastMessageAt: c.lastMessageAt || c.messages[0]?.createdAt || c.createdAt,
                unreadCount: unreadMap.get(c.id) || 0,
            };
        });
        return formatted;
    }
    /**
     * Retrieves conversation details and message history (supports cursor `before` pagination and `after` delta sync)
     */
    static async getConversationMessages(conversationId, userId, role, options = {}) {
        const conversation = await prisma.conversation.findUnique({
            where: { id: conversationId },
            include: {
                buyer: {
                    select: {
                        id: true,
                        fullName: true,
                        phone: true,
                        role: true,
                        userProfile: { select: { avatarUrl: true } },
                    },
                },
                farmer: {
                    select: {
                        id: true,
                        fullName: true,
                        phone: true,
                        role: true,
                        userProfile: { select: { avatarUrl: true } },
                        farmerProfile: { select: { id: true, farmName: true, verificationStatus: true } },
                    },
                },
            },
        });
        if (!conversation) {
            throw new NotFoundError('Conversation', 'NOT_FOUND', 'conversationId');
        }
        // Role-based authorization
        const isParticipant = conversation.buyerId === userId || conversation.farmerId === userId;
        const isSuperOrAdmin = role === 'ADMIN' || role === 'SUPERADMIN';
        if (!isParticipant && !isSuperOrAdmin) {
            throw new ForbiddenError('You do not have permission to view this conversation.');
        }
        const messageSelect = {
            id: true,
            conversationId: true,
            senderId: true,
            content: true,
            isRead: true,
            readAt: true,
            createdAt: true,
            sender: {
                select: {
                    id: true,
                    fullName: true,
                    role: true,
                    userProfile: { select: { avatarUrl: true } },
                },
            },
        };
        const rawLimit = Number(options.limit);
        const take = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, Math.floor(rawLimit)) : 100;
        let messages = [];
        let hasMoreOlder = false;
        let nextBeforeCursor = null;
        if (options.after) {
            let afterDate = null;
            const parsedAfter = new Date(options.after);
            if (!Number.isNaN(parsedAfter.getTime())) {
                afterDate = parsedAfter;
            }
            else {
                const anchor = await prisma.chatMessage.findFirst({
                    where: { id: options.after, conversationId },
                    select: { createdAt: true },
                });
                if (anchor)
                    afterDate = anchor.createdAt;
            }
            messages = await prisma.chatMessage.findMany({
                where: {
                    conversationId,
                    ...(afterDate ? { createdAt: { gt: afterDate } } : {}),
                },
                orderBy: { createdAt: 'asc' },
                take: 100,
                select: messageSelect,
            });
        }
        else {
            let beforeDate = null;
            if (options.before) {
                const parsedBefore = new Date(options.before);
                if (!Number.isNaN(parsedBefore.getTime())) {
                    beforeDate = parsedBefore;
                }
                else {
                    const anchor = await prisma.chatMessage.findFirst({
                        where: { id: options.before, conversationId },
                        select: { createdAt: true },
                    });
                    if (anchor)
                        beforeDate = anchor.createdAt;
                }
            }
            const descRows = await prisma.chatMessage.findMany({
                where: {
                    conversationId,
                    ...(beforeDate ? { createdAt: { lt: beforeDate } } : {}),
                },
                orderBy: { createdAt: 'desc' },
                take: take + 1,
                select: messageSelect,
            });
            hasMoreOlder = descRows.length > take;
            const pageRows = hasMoreOlder ? descRows.slice(0, take) : descRows;
            messages = pageRows.reverse();
            if (hasMoreOlder && messages.length > 0) {
                const oldest = messages[0];
                nextBeforeCursor =
                    oldest.createdAt instanceof Date
                        ? oldest.createdAt.toISOString()
                        : String(oldest.createdAt);
            }
        }
        // Auto mark partner's messages as read if opened by participant
        if (isParticipant) {
            const readRes = await prisma.chatMessage.updateMany({
                where: {
                    conversationId,
                    senderId: { not: userId },
                    isRead: false,
                },
                data: {
                    isRead: true,
                    readAt: new Date(),
                },
            });
            if (readRes.count > 0) {
                emitChatStatus({
                    conversationId,
                    status: 'read',
                    actorId: userId,
                    readCount: readRes.count,
                });
            }
        }
        const isBuyer = conversation.buyerId === userId;
        const partner = isBuyer ? conversation.farmer : conversation.buyer;
        return {
            conversation: {
                id: conversation.id,
                buyerId: conversation.buyerId,
                farmerId: conversation.farmerId,
                partnerId: partner.id,
                partnerName: partner.fullName,
                partnerPhone: partner.phone,
                partnerAvatarUrl: partner.userProfile?.avatarUrl || null,
                partnerFarmName: isBuyer ? conversation.farmer.farmerProfile?.farmName : undefined,
                partnerVerificationStatus: isBuyer ? conversation.farmer.farmerProfile?.verificationStatus : undefined,
                createdAt: conversation.createdAt,
            },
            messages,
            pagination: {
                hasMoreOlder,
                nextBeforeCursor,
                syncedAt: new Date().toISOString(),
            },
        };
    }
    /**
     * Sends a message within a conversation (idempotent when clientMessageId is supplied)
     */
    static async sendMessage(conversationId, senderId, content, options = {}) {
        if (!content || typeof content !== 'string' || content.trim().length === 0) {
            throw new ValidationError('Message content cannot be empty.', 'content');
        }
        const trimmed = content.trim();
        if (trimmed.length > 2000) {
            throw new ValidationError('Message content exceeds the 2,000 character limit.', 'content');
        }
        const clientMessageId = options.clientMessageId?.trim().slice(0, 120) || undefined;
        const cacheKey = clientMessageId ? `${conversationId}:${senderId}:${clientMessageId}` : null;
        if (cacheKey) {
            const existing = getCachedIdempotentMessage(cacheKey);
            if (existing) {
                return existing;
            }
        }
        const conversation = await prisma.conversation.findUnique({
            where: { id: conversationId },
        });
        if (!conversation) {
            throw new NotFoundError('Conversation', 'NOT_FOUND', 'conversationId');
        }
        if (conversation.buyerId !== senderId && conversation.farmerId !== senderId) {
            throw new ForbiddenError('You are not authorized to send messages in this conversation.');
        }
        const message = await prisma.$transaction(async (tx) => {
            const createdMessage = await tx.chatMessage.create({
                data: {
                    conversationId,
                    senderId,
                    content: trimmed,
                },
                include: {
                    sender: {
                        select: {
                            id: true,
                            fullName: true,
                            role: true,
                            userProfile: { select: { avatarUrl: true } },
                        },
                    },
                },
            });
            await tx.conversation.update({
                where: { id: conversationId },
                data: {
                    lastMessageText: trimmed.slice(0, 100),
                    lastMessageAt: new Date(),
                },
            });
            return createdMessage;
        });
        const recipientId = conversation.buyerId === senderId ? conversation.farmerId : conversation.buyerId;
        const payload = {
            ...message,
            ...(clientMessageId ? { clientMessageId } : {}),
            deliveryStatus: 'sent',
        };
        if (cacheKey) {
            setCachedIdempotentMessage(cacheKey, payload);
        }
        // Broadcast real-time event without duplicating persistence logic
        emitChatMessage({
            conversationId,
            recipientId,
            message: payload,
        });
        // Notify recipient
        const msgNotif = await prisma.notification
            .create({
            data: {
                userId: recipientId,
                title: `New message from ${message.sender.fullName}`,
                message: trimmed.length > 80 ? `${trimmed.slice(0, 80)}...` : trimmed,
                type: 'DIRECT_MESSAGE',
                channel: 'IN_APP',
                status: 'SENT',
                sentAt: new Date(),
                metadata: {
                    conversationId,
                    senderId,
                    actionPath: `/shared/messages/${conversationId}`,
                },
            },
        })
            .catch((err) => {
            console.warn('[Message Notification Error]', err);
            return null;
        });
        if (msgNotif) {
            emitUserNotification({
                userId: recipientId,
                notification: {
                    id: msgNotif.id,
                    title: msgNotif.title,
                    message: msgNotif.message,
                    type: msgNotif.type,
                    metadata: msgNotif.metadata ?? null,
                    createdAt: msgNotif.createdAt,
                },
            });
        }
        return payload;
    }
    /**
     * Marks unread messages in a conversation as read
     */
    static async markAsRead(conversationId, userId) {
        const conversation = await prisma.conversation.findUnique({
            where: { id: conversationId },
            select: { id: true, buyerId: true, farmerId: true },
        });
        if (!conversation) {
            throw new NotFoundError('conversation', 'CONVERSATION_NOT_FOUND');
        }
        if (conversation.buyerId !== userId && conversation.farmerId !== userId) {
            throw new ForbiddenError('You are not a participant of this conversation.');
        }
        const updated = await prisma.chatMessage.updateMany({
            where: {
                conversationId,
                senderId: { not: userId },
                isRead: false,
            },
            data: {
                isRead: true,
                readAt: new Date(),
            },
        });
        if (updated.count > 0) {
            emitChatStatus({
                conversationId,
                status: 'read',
                actorId: userId,
                readCount: updated.count,
            });
        }
        return { readCount: updated.count };
    }
}
//# sourceMappingURL=message.service.js.map