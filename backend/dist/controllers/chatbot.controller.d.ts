import type { Request, Response, NextFunction } from 'express';
/**
 * GET /api/chatbot/status
 */
export declare function handleGetAssistantStatus(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/chatbot/suggestions?language=en|am|om
 */
export declare function handleGetSuggestedQuestions(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/chatbot/message
 */
export declare function handleChatMessage(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/chatbot/stream
 * Server-Sent Events streaming endpoint.
 */
export declare function handleChatStream(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
export declare function handleListConversations(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
export declare function handleCreateConversation(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
export declare function handleGetConversationMessages(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
export declare function handleRenameConversation(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
export declare function handleDeleteConversation(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * GET /api/chatbot/knowledge/status (ADMIN / SUPERADMIN)
 */
export declare function handleGetKnowledgeStatus(_req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
/**
 * POST /api/chatbot/knowledge/ingest (ADMIN / SUPERADMIN)
 */
export declare function handleTriggerKnowledgeIngestion(req: Request, res: Response, next: NextFunction): Promise<void | Response<any, Record<string, any>>>;
//# sourceMappingURL=chatbot.controller.d.ts.map