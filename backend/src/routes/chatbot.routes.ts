import { Router } from 'express';
import { optionalAuth, requireAuth, requireRole } from '../middleware/requireAuth.js';
import {
  aiChatRateLimiter,
  aiKnowledgeIngestRateLimiter,
  apiRateLimiter,
} from '../middleware/rateLimiter.js';
import {
  handleChatMessage,
  handleChatStream,
  handleCreateConversation,
  handleDeleteConversation,
  handleGetAssistantStatus,
  handleGetConversationMessages,
  handleGetKnowledgeStatus,
  handleGetSuggestedQuestions,
  handleListConversations,
  handleRenameConversation,
  handleTriggerKnowledgeIngestion,
} from '../controllers/chatbot.controller.js';

const router = Router();

// Public/optional-auth endpoints: Guests get doc & public catalog help; signed-in users get live role tools
router.get('/status', optionalAuth, apiRateLimiter, handleGetAssistantStatus);
router.get('/suggestions', optionalAuth, apiRateLimiter, handleGetSuggestedQuestions);
router.post('/message', optionalAuth, aiChatRateLimiter, handleChatMessage);
router.post('/stream', optionalAuth, aiChatRateLimiter, handleChatStream);

// Authenticated personal conversation persistence (strict per-user ownership)
router.get('/conversations', requireAuth, apiRateLimiter, handleListConversations);
router.post('/conversations', requireAuth, apiRateLimiter, handleCreateConversation);
router.get('/conversations/:id', requireAuth, apiRateLimiter, handleGetConversationMessages);
router.patch('/conversations/:id', requireAuth, apiRateLimiter, handleRenameConversation);
router.delete('/conversations/:id', requireAuth, apiRateLimiter, handleDeleteConversation);

// Administrative Knowledge Base RAG inspection & ingestion trigger (isolated from runtime retrieval)
router.get('/knowledge/status', requireAuth, requireRole('ADMIN', 'SUPERADMIN'), apiRateLimiter, handleGetKnowledgeStatus);
router.post(
  '/knowledge/ingest',
  requireAuth,
  requireRole('ADMIN', 'SUPERADMIN'),
  aiKnowledgeIngestRateLimiter,
  handleTriggerKnowledgeIngestion
);

export default router;
