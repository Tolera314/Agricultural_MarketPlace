import { AppError } from '../../utils/errors.js';
export interface GroqToolDefinition {
    type: 'function';
    function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
    };
}
export interface GroqToolCall {
    id: string;
    type: 'function';
    function: {
        name: string;
        arguments: string;
    };
}
export interface GroqChatMessage {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string | null;
    tool_calls?: GroqToolCall[];
    tool_call_id?: string;
    name?: string;
}
export interface GroqCompletionRequest {
    messages: GroqChatMessage[];
    tools?: GroqToolDefinition[] | undefined;
    toolChoice?: 'auto' | 'none' | undefined;
    temperature?: number | undefined;
    maxTokens?: number | undefined;
}
export interface GroqCompletionResponse {
    content: string;
    toolCalls: GroqToolCall[];
    finishReason: string;
    model: string;
    usage?: {
        promptTokens?: number | undefined;
        completionTokens?: number | undefined;
        totalTokens?: number | undefined;
    };
}
export interface GroqStreamDelta {
    contentDelta?: string;
    toolCalls?: GroqToolCall[];
    finishReason?: string | null;
}
export interface GroqClientAdapter {
    chatCompletion(req: GroqCompletionRequest): Promise<GroqCompletionResponse>;
    chatCompletionStream(req: GroqCompletionRequest): AsyncIterable<GroqStreamDelta>;
}
export declare class AiServiceUnavailableError extends AppError {
    constructor(message?: string, code?: string, statusCode?: number);
}
export declare function __setGroqClientForTesting(adapter: GroqClientAdapter | null): void;
export declare function getGroqClient(): GroqClientAdapter;
//# sourceMappingURL=groq-client.d.ts.map