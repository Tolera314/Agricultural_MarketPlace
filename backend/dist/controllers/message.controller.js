import { MessageService } from '../services/message.service.js';
import { ValidationError, AuthenticationError } from '../utils/errors.js';
function paramId(req) {
    const raw = req.params.id;
    if (Array.isArray(raw))
        return raw[0] || '';
    return raw || '';
}
export async function startOrGetConversation(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            throw new AuthenticationError('Authentication required. Please sign in to message farmers.');
        }
        const { farmerId, initialMessage } = req.body;
        if (!farmerId || typeof farmerId !== 'string') {
            throw new ValidationError('Farmer identifier is required to start a conversation.', 'farmerId');
        }
        const conversation = await MessageService.startOrGetConversation(userId, farmerId, initialMessage);
        return res.status(201).json({
            success: true,
            data: conversation,
        });
    }
    catch (err) {
        next(err);
    }
}
export async function getConversations(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            throw new AuthenticationError('Authentication required.');
        }
        const conversations = await MessageService.getConversations(userId);
        return res.json({
            success: true,
            data: conversations,
        });
    }
    catch (err) {
        next(err);
    }
}
export async function getConversationMessages(req, res, next) {
    try {
        const userId = req.auth?.sub;
        const role = req.auth?.role || '';
        if (!userId) {
            throw new AuthenticationError('Authentication required.');
        }
        const id = paramId(req);
        if (!id) {
            throw new ValidationError('Conversation ID is required.', 'id');
        }
        const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
        const before = typeof req.query.before === 'string' ? req.query.before : undefined;
        const after = typeof req.query.after === 'string' ? req.query.after : undefined;
        const data = await MessageService.getConversationMessages(id, userId, role, {
            ...(limit !== undefined && Number.isFinite(limit) ? { limit } : {}),
            ...(before !== undefined ? { before } : {}),
            ...(after !== undefined ? { after } : {}),
        });
        return res.json({
            success: true,
            data,
        });
    }
    catch (err) {
        next(err);
    }
}
export async function sendMessage(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            throw new AuthenticationError('Authentication required.');
        }
        const id = paramId(req);
        const { content, clientMessageId } = req.body;
        if (!id) {
            throw new ValidationError('Conversation ID is required.', 'id');
        }
        const message = await MessageService.sendMessage(id, userId, content, {
            ...(typeof clientMessageId === 'string' && clientMessageId.trim()
                ? { clientMessageId: clientMessageId.trim() }
                : {}),
        });
        return res.status(201).json({
            success: true,
            data: message,
        });
    }
    catch (err) {
        next(err);
    }
}
export async function markAsRead(req, res, next) {
    try {
        const userId = req.auth?.sub;
        if (!userId) {
            throw new AuthenticationError('Authentication required.');
        }
        const id = paramId(req);
        if (!id) {
            throw new ValidationError('Conversation ID is required.', 'id');
        }
        const result = await MessageService.markAsRead(id, userId);
        return res.json({
            success: true,
            data: result,
        });
    }
    catch (err) {
        next(err);
    }
}
//# sourceMappingURL=message.controller.js.map