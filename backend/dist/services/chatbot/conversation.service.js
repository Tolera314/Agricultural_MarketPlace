import prisma from '../../config/prisma.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors.js';
function deriveConversationTitle(seedText) {
    const clean = (seedText || '').replace(/\s+/g, ' ').trim();
    if (!clean)
        return 'New conversation';
    return clean.length <= 64 ? clean : `${clean.slice(0, 61)}...`;
}
export const conversationService = {
    async createConversation(params) {
        const cleanTitle = params.title?.trim()
            ? deriveConversationTitle(params.title)
            : 'New conversation';
        const lang = params.language === 'am' || params.language === 'om' ? params.language : 'en';
        return prisma.aiChatConversation.create({
            data: {
                userId: params.userId,
                title: cleanTitle,
                language: lang,
                ...(params.roleSnapshot && ['BUYER', 'FARMER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'].includes(params.roleSnapshot)
                    ? { roleSnapshot: params.roleSnapshot }
                    : {}),
            },
            select: {
                id: true,
                title: true,
                language: true,
                lastMessageAt: true,
                createdAt: true,
                updatedAt: true,
            },
        });
    },
    async listConversations(userId, page = 1, limit = 20) {
        const take = Math.min(50, Math.max(1, Math.floor(limit)));
        const skip = (Math.max(1, Math.floor(page)) - 1) * take;
        const [conversations, total] = await Promise.all([
            prisma.aiChatConversation.findMany({
                where: { userId },
                orderBy: { lastMessageAt: 'desc' },
                take,
                skip,
                select: {
                    id: true,
                    title: true,
                    language: true,
                    lastMessageAt: true,
                    createdAt: true,
                    messages: {
                        orderBy: { createdAt: 'desc' },
                        take: 1,
                        select: { content: true, role: true, createdAt: true },
                    },
                    _count: { select: { messages: true } },
                },
            }),
            prisma.aiChatConversation.count({ where: { userId } }),
        ]);
        return {
            conversations: conversations.map((c) => ({
                id: c.id,
                title: c.title,
                language: c.language,
                lastMessageAt: c.lastMessageAt,
                createdAt: c.createdAt,
                messageCount: c._count.messages,
                lastMessagePreview: c.messages[0]?.content?.slice(0, 120) || null,
            })),
            total,
            page: Math.max(1, Math.floor(page)),
            limit: take,
        };
    },
    async getConversationMessages(params) {
        const conv = await prisma.aiChatConversation.findUnique({
            where: { id: params.conversationId },
            select: { id: true, userId: true, title: true, language: true, lastMessageAt: true, createdAt: true },
        });
        if (!conv) {
            throw new NotFoundError('Conversation');
        }
        if (conv.userId !== params.userId) {
            throw new ForbiddenError('You do not have permission to access this conversation.');
        }
        const take = Math.min(100, Math.max(1, Math.floor(params.limit ?? 50)));
        const messages = await prisma.aiChatMessage.findMany({
            where: { conversationId: conv.id },
            orderBy: { createdAt: 'asc' },
            take,
            ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
            select: {
                id: true,
                role: true,
                content: true,
                language: true,
                sourceReferences: true,
                toolsUsed: true,
                metadata: true,
                createdAt: true,
            },
        });
        return {
            conversation: {
                id: conv.id,
                title: conv.title,
                language: conv.language,
                lastMessageAt: conv.lastMessageAt,
                createdAt: conv.createdAt,
            },
            messages,
            nextCursor: messages.length === take ? messages[messages.length - 1]?.id ?? null : null,
        };
    },
    async renameConversation(conversationId, userId, title) {
        const clean = title.trim();
        if (!clean || clean.length > 100) {
            throw new ValidationError('Conversation title must be between 1 and 100 characters.', 'title');
        }
        const conv = await prisma.aiChatConversation.findUnique({
            where: { id: conversationId },
            select: { id: true, userId: true },
        });
        if (!conv)
            throw new NotFoundError('Conversation');
        if (conv.userId !== userId) {
            throw new ForbiddenError('You do not have permission to rename this conversation.');
        }
        return prisma.aiChatConversation.update({
            where: { id: conversationId },
            data: { title: clean },
            select: { id: true, title: true, language: true, lastMessageAt: true, updatedAt: true },
        });
    },
    async deleteConversation(conversationId, userId) {
        const conv = await prisma.aiChatConversation.findUnique({
            where: { id: conversationId },
            select: { id: true, userId: true },
        });
        if (!conv)
            throw new NotFoundError('Conversation');
        if (conv.userId !== userId) {
            throw new ForbiddenError('You do not have permission to delete this conversation.');
        }
        await prisma.aiChatConversation.delete({ where: { id: conversationId } });
        return { deleted: true, conversationId };
    },
    async appendExchange(params) {
        return prisma.$transaction(async (tx) => {
            let convId = params.conversationId || null;
            if (convId) {
                const existing = await tx.aiChatConversation.findUnique({
                    where: { id: convId },
                    select: { id: true, userId: true, title: true },
                });
                if (!existing || existing.userId !== params.userId) {
                    throw new ForbiddenError('You do not have permission to continue this conversation.');
                }
                if (existing.title === 'New conversation') {
                    await tx.aiChatConversation.update({
                        where: { id: existing.id },
                        data: { title: deriveConversationTitle(params.userContent), language: params.language },
                    });
                }
            }
            else {
                const created = await tx.aiChatConversation.create({
                    data: {
                        userId: params.userId,
                        title: deriveConversationTitle(params.userContent),
                        language: params.language,
                        ...(params.roleSnapshot && ['BUYER', 'FARMER', 'DELIVERY_WORKER', 'ADMIN', 'SUPERADMIN'].includes(params.roleSnapshot)
                            ? { roleSnapshot: params.roleSnapshot }
                            : {}),
                    },
                    select: { id: true },
                });
                convId = created.id;
            }
            const userMsg = await tx.aiChatMessage.create({
                data: {
                    conversationId: convId,
                    role: 'USER',
                    content: params.userContent,
                    language: params.language,
                },
                select: { id: true, role: true, content: true, createdAt: true },
            });
            const assistantMsg = await tx.aiChatMessage.create({
                data: {
                    conversationId: convId,
                    role: 'ASSISTANT',
                    content: params.assistantContent,
                    language: params.language,
                    sourceReferences: params.sourceReferences,
                    toolsUsed: params.toolsUsed,
                    ...(params.retrievedAt ? { metadata: { retrievedAt: params.retrievedAt } } : {}),
                },
                select: {
                    id: true,
                    role: true,
                    content: true,
                    language: true,
                    sourceReferences: true,
                    toolsUsed: true,
                    metadata: true,
                    createdAt: true,
                },
            });
            await tx.aiChatConversation.update({
                where: { id: convId },
                data: { lastMessageAt: new Date(), language: params.language },
            });
            return { conversationId: convId, userMessage: userMsg, assistantMessage: assistantMsg };
        });
    },
};
//# sourceMappingURL=conversation.service.js.map