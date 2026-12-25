import prisma from '../config/prisma.js';
import { getAiConfig, isGroqConfigured } from '../config/ai.js';
import { getSuggestedQuestions, runAssistantTurn, streamAssistantTurn, } from '../services/ai/ai-orchestrator.js';
import { validateIncomingChatMessage } from '../services/ai/response-validator.js';
import { conversationService } from '../services/chatbot/conversation.service.js';
import { detectPgVectorExtension, ingestApprovedKnowledgeBase, } from '../services/knowledge/knowledge-ingestion.js';
import { AppError, ValidationError } from '../utils/errors.js';
import { releaseGuestAiSlot, tryAcquireGuestAiSlot } from '../middleware/rateLimiter.js';
function resolveRequestedLanguage(raw) {
    if (typeof raw !== 'string')
        return undefined;
    const clean = raw.trim().toLowerCase();
    if (clean === 'am' || clean === 'om' || clean === 'en')
        return clean;
    return undefined;
}
function resolveActorRole(req) {
    const role = req.auth?.role;
    if (role === 'BUYER' ||
        role === 'FARMER' ||
        role === 'DELIVERY_WORKER' ||
        role === 'ADMIN' ||
        role === 'SUPERADMIN') {
        return role;
    }
    return 'GUEST';
}
function getParamId(req) {
    const raw = req.params.id;
    const val = Array.isArray(raw) ? raw[0] : raw;
    if (!val)
        throw new ValidationError('Identifier is required.', 'id');
    return val;
}
/**
 * GET /api/chatbot/status
 */
export async function handleGetAssistantStatus(req, res, next) {
    try {
        const cfg = getAiConfig();
        const role = resolveActorRole(req);
        const docsCount = await prisma.knowledgeDocument.count({
            where: { isApproved: true, isActive: true },
        });
        return res.json({
            success: true,
            data: {
                aiConfigured: isGroqConfigured(),
                status: isGroqConfigured() ? 'OPERATIONAL' : 'DEGRADED',
                degradedReason: isGroqConfigured() ? null : 'GROQ_API_KEY not configured',
                model: cfg.groqModel,
                embeddingProvider: cfg.embeddingProvider,
                knowledgeDocumentsIndexed: docsCount,
                marketplaceOperational: true,
                role,
                supportedLanguages: ['en', 'am', 'om'],
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/chatbot/suggestions?language=en|am|om
 */
export async function handleGetSuggestedQuestions(req, res, next) {
    try {
        const role = resolveActorRole(req);
        let language = resolveRequestedLanguage(req.query.language);
        if (!language && req.auth?.sub) {
            const profile = await prisma.userProfile.findUnique({
                where: { userId: req.auth.sub },
                select: { preferredLanguage: true },
            });
            language = resolveRequestedLanguage(profile?.preferredLanguage) || 'en';
        }
        return res.json({
            success: true,
            data: {
                role,
                language: language || 'en',
                suggestions: getSuggestedQuestions(role, language || 'en'),
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * POST /api/chatbot/message
 */
export async function handleChatMessage(req, res, next) {
    let guestSlotAcquired = false;
    try {
        const isGuest = !req.auth?.sub;
        const validation = validateIncomingChatMessage(req.body?.message, {
            maxLength: isGuest ? 500 : 2000,
        });
        if (!validation.ok) {
            return res.status(400).json({
                success: false,
                error: { code: 'VALIDATION_ERROR', field: 'message', message: validation.message },
            });
        }
        if (req.body?.language !== undefined && req.body?.language !== null) {
            const resolvedLang = resolveRequestedLanguage(req.body.language);
            if (!resolvedLang) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'UNSUPPORTED_LANGUAGE',
                        field: 'language',
                        message: 'Supported assistant languages are English (en), Amharic (am), and Afaan Oromo (om).',
                    },
                });
            }
        }
        if (isGuest) {
            if (!tryAcquireGuestAiSlot()) {
                return res.status(429).json({
                    success: false,
                    error: {
                        code: 'GUEST_AI_CONCURRENCY_LIMIT',
                        message: 'Guest assistant capacity is temporarily busy. Please sign in or retry in a few seconds.',
                    },
                });
            }
            guestSlotAcquired = true;
        }
        const conversationId = typeof req.body?.conversationId === 'string' && req.body.conversationId.trim()
            ? req.body.conversationId.trim()
            : null;
        const result = await runAssistantTurn({
            authUserId: req.auth?.sub || null,
            authRole: req.auth?.role || null,
            message: validation.text,
            conversationId,
            language: resolveRequestedLanguage(req.body?.language),
        });
        return res.json({
            success: true,
            data: result,
        });
    }
    catch (err) {
        return next(err);
    }
    finally {
        if (guestSlotAcquired) {
            releaseGuestAiSlot();
        }
    }
}
/**
 * POST /api/chatbot/stream
 * Server-Sent Events streaming endpoint.
 */
export async function handleChatStream(req, res, next) {
    let guestSlotAcquired = false;
    try {
        const isGuest = !req.auth?.sub;
        const validation = validateIncomingChatMessage(req.body?.message, {
            maxLength: isGuest ? 500 : 2000,
        });
        if (!validation.ok) {
            return res.status(400).json({
                success: false,
                error: { code: 'VALIDATION_ERROR', field: 'message', message: validation.message },
            });
        }
        if (req.body?.language !== undefined && req.body?.language !== null && !resolveRequestedLanguage(req.body.language)) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'UNSUPPORTED_LANGUAGE',
                    field: 'language',
                    message: 'Supported assistant languages are English (en), Amharic (am), and Afaan Oromo (om).',
                },
            });
        }
        if (isGuest) {
            if (!tryAcquireGuestAiSlot()) {
                return res.status(429).json({
                    success: false,
                    error: {
                        code: 'GUEST_AI_CONCURRENCY_LIMIT',
                        message: 'Guest assistant capacity is temporarily busy. Please sign in or retry in a few seconds.',
                    },
                });
            }
            guestSlotAcquired = true;
        }
        const conversationId = typeof req.body?.conversationId === 'string' && req.body.conversationId.trim()
            ? req.body.conversationId.trim()
            : null;
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();
        let closed = false;
        req.on('close', () => {
            closed = true;
        });
        const writeEvent = (eventName, payload) => {
            if (closed || res.writableEnded)
                return;
            res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
        };
        try {
            await streamAssistantTurn({
                authUserId: req.auth?.sub || null,
                authRole: req.auth?.role || null,
                message: validation.text,
                conversationId,
                language: resolveRequestedLanguage(req.body?.language),
            }, {
                onMeta: (meta) => writeEvent('meta', meta),
                onToken: (token) => writeEvent('token', { token }),
                onDone: (final) => writeEvent('done', final),
            });
            if (!closed && !res.writableEnded)
                res.end();
        }
        catch (err) {
            const safeMessage = err instanceof AppError
                ? err.message
                : 'The AI assistant encountered an error. Core marketplace features continue working normally.';
            const safeCode = err instanceof AppError ? err.code : 'AI_STREAM_ERROR';
            writeEvent('error', { code: safeCode, message: safeMessage });
            if (!closed && !res.writableEnded)
                res.end();
        }
    }
    catch (err) {
        return next(err);
    }
    finally {
        if (guestSlotAcquired) {
            releaseGuestAiSlot();
        }
    }
}
export async function handleListConversations(req, res, next) {
    try {
        const page = Number(req.query.page) || 1;
        const limit = Number(req.query.limit) || 20;
        const data = await conversationService.listConversations(req.auth.sub, page, limit);
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function handleCreateConversation(req, res, next) {
    try {
        const conv = await conversationService.createConversation({
            userId: req.auth.sub,
            title: typeof req.body?.title === 'string' ? req.body.title : undefined,
            language: resolveRequestedLanguage(req.body?.language),
            roleSnapshot: req.auth?.role,
        });
        return res.status(201).json({ success: true, data: { conversation: conv } });
    }
    catch (err) {
        return next(err);
    }
}
export async function handleGetConversationMessages(req, res, next) {
    try {
        const conversationId = getParamId(req);
        const limit = Number(req.query.limit) || 50;
        const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
        const data = await conversationService.getConversationMessages({
            conversationId,
            userId: req.auth.sub,
            limit,
            cursor,
        });
        return res.json({ success: true, data });
    }
    catch (err) {
        return next(err);
    }
}
export async function handleRenameConversation(req, res, next) {
    try {
        const conversationId = getParamId(req);
        const title = typeof req.body?.title === 'string' ? req.body.title : '';
        const updated = await conversationService.renameConversation(conversationId, req.auth.sub, title);
        return res.json({ success: true, data: { conversation: updated } });
    }
    catch (err) {
        return next(err);
    }
}
export async function handleDeleteConversation(req, res, next) {
    try {
        const conversationId = getParamId(req);
        const result = await conversationService.deleteConversation(conversationId, req.auth.sub);
        return res.json({ success: true, data: result });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * GET /api/chatbot/knowledge/status (ADMIN / SUPERADMIN)
 */
export async function handleGetKnowledgeStatus(_req, res, next) {
    try {
        const [documents, pgvectorEnabled] = await Promise.all([
            prisma.knowledgeDocument.findMany({
                orderBy: [{ category: 'asc' }, { slug: 'asc' }],
                select: {
                    id: true,
                    slug: true,
                    title: true,
                    category: true,
                    language: true,
                    version: true,
                    sourcePath: true,
                    isApproved: true,
                    isActive: true,
                    chunkCount: true,
                    indexedAt: true,
                },
            }),
            detectPgVectorExtension(),
        ]);
        return res.json({
            success: true,
            data: {
                pgvectorEnabled,
                documentCount: documents.length,
                totalChunks: documents.reduce((acc, d) => acc + d.chunkCount, 0),
                documents,
            },
        });
    }
    catch (err) {
        return next(err);
    }
}
/**
 * POST /api/chatbot/knowledge/ingest (ADMIN / SUPERADMIN)
 */
export async function handleTriggerKnowledgeIngestion(req, res, next) {
    try {
        const forceReindex = Boolean(req.body?.forceReindex);
        const summary = await ingestApprovedKnowledgeBase({
            indexedById: req.auth.sub,
            forceReindex,
        });
        return res.json({ success: true, data: summary });
    }
    catch (err) {
        return next(err);
    }
}
//# sourceMappingURL=chatbot.controller.js.map