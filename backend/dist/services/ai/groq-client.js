import { Groq } from 'groq-sdk';
import { getAiConfig } from '../../config/ai.js';
import { AppError } from '../../utils/errors.js';
export class AiServiceUnavailableError extends AppError {
    constructor(message = 'The AI assistant is temporarily unavailable. Marketplace features continue operating normally.', code = 'AI_UNAVAILABLE', statusCode = 503) {
        super({
            message,
            statusCode,
            code,
            category: 'SERVER',
        });
    }
}
let testOverrideAdapter = null;
let cachedSdkKey = null;
let cachedSdkInstance = null;
export function __setGroqClientForTesting(adapter) {
    testOverrideAdapter = adapter;
}
function getSdkInstance() {
    const cfg = getAiConfig();
    if (!cfg.groqApiKey) {
        throw new AiServiceUnavailableError('AI assistant is not configured on this server (missing GROQ_API_KEY). Core marketplace features remain fully available.', 'AI_NOT_CONFIGURED', 503);
    }
    if (!cachedSdkInstance || cachedSdkKey !== cfg.groqApiKey) {
        cachedSdkInstance = new Groq({
            apiKey: cfg.groqApiKey,
            timeout: cfg.groqTimeoutMs,
            maxRetries: 0,
        });
        cachedSdkKey = cfg.groqApiKey;
    }
    return cachedSdkInstance;
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
function isRetryableStatus(status) {
    return status === 429 || (typeof status === 'number' && status >= 500 && status <= 599);
}
function normalizeGroqError(err) {
    if (err instanceof AiServiceUnavailableError)
        return err;
    const anyErr = err;
    const status = typeof anyErr?.status === 'number' ? anyErr.status : 503;
    // Log server-side cleanly without exposing keys or full provider payload to clients
    console.error('[GroqClient Error]', {
        status,
        name: anyErr?.name || 'Error',
        code: anyErr?.code || 'GROQ_ERROR',
        message: anyErr?.message ? String(anyErr.message).slice(0, 240) : 'Unknown Groq error',
    });
    if (anyErr?.name === 'AbortError' || anyErr?.code === 'ETIMEDOUT') {
        return new AiServiceUnavailableError('The AI assistant took too long to respond. Please try again in a moment.', 'AI_TIMEOUT', 504);
    }
    if (status === 429) {
        return new AiServiceUnavailableError('The AI assistant is handling high traffic right now. Please wait a few seconds and retry.', 'AI_RATE_LIMITED', 429);
    }
    if (status === 401 || status === 403 || status === 404) {
        return new AiServiceUnavailableError('The AI provider configuration needs attention. Please use Marketplace search or contact Support.', 'AI_CONFIG_ERROR', 503);
    }
    return new AiServiceUnavailableError();
}
function mapSdkMessages(messages) {
    return messages.map((msg) => {
        if (msg.role === 'tool') {
            return {
                role: 'tool',
                tool_call_id: msg.tool_call_id || 'tool-call',
                content: msg.content || '',
            };
        }
        if (msg.role === 'assistant' && msg.tool_calls && msg.tool_calls.length > 0) {
            return {
                role: 'assistant',
                content: msg.content ?? '',
                tool_calls: msg.tool_calls.map((tc) => ({
                    id: tc.id,
                    type: 'function',
                    function: {
                        name: tc.function.name,
                        arguments: tc.function.arguments,
                    },
                })),
            };
        }
        return {
            role: msg.role === 'system' ? 'system' : msg.role === 'assistant' ? 'assistant' : 'user',
            content: msg.content ?? '',
        };
    });
}
class LiveGroqClient {
    async chatCompletion(req) {
        const cfg = getAiConfig();
        const client = getSdkInstance();
        let lastError;
        for (let attempt = 0; attempt <= 2; attempt++) {
            const controller = new AbortController();
            const timeoutHandle = setTimeout(() => controller.abort(), cfg.groqTimeoutMs);
            try {
                const completion = await client.chat.completions.create({
                    model: cfg.groqModel,
                    messages: mapSdkMessages(req.messages),
                    temperature: req.temperature ?? cfg.groqTemperature,
                    max_tokens: req.maxTokens ?? cfg.groqMaxTokens,
                    ...(req.tools && req.tools.length > 0
                        ? {
                            tools: req.tools,
                            tool_choice: req.toolChoice ?? 'auto',
                        }
                        : {}),
                }, { signal: controller.signal });
                clearTimeout(timeoutHandle);
                const choice = completion.choices[0];
                const msg = choice?.message;
                const toolCalls = (msg?.tool_calls || []).map((tc) => ({
                    id: tc.id,
                    type: 'function',
                    function: {
                        name: tc.function?.name || '',
                        arguments: tc.function?.arguments || '{}',
                    },
                }));
                return {
                    content: msg?.content || '',
                    toolCalls,
                    finishReason: choice?.finish_reason || 'stop',
                    model: completion.model || cfg.groqModel,
                    ...(completion.usage
                        ? {
                            usage: {
                                promptTokens: completion.usage.prompt_tokens,
                                completionTokens: completion.usage.completion_tokens,
                                totalTokens: completion.usage.total_tokens,
                            },
                        }
                        : {}),
                };
            }
            catch (err) {
                clearTimeout(timeoutHandle);
                lastError = err;
                const status = err?.status;
                const isAbort = err?.name === 'AbortError';
                if (attempt < 2 && (isRetryableStatus(status) || isAbort)) {
                    await sleep(250 * Math.pow(2, attempt));
                    continue;
                }
                throw normalizeGroqError(err);
            }
        }
        throw normalizeGroqError(lastError);
    }
    async *chatCompletionStream(req) {
        const cfg = getAiConfig();
        const client = getSdkInstance();
        const controller = new AbortController();
        const timeoutHandle = setTimeout(() => controller.abort(), cfg.groqTimeoutMs);
        try {
            const stream = await client.chat.completions.create({
                model: cfg.groqModel,
                messages: mapSdkMessages(req.messages),
                temperature: req.temperature ?? cfg.groqTemperature,
                max_tokens: req.maxTokens ?? cfg.groqMaxTokens,
                stream: true,
            }, { signal: controller.signal });
            for await (const chunk of stream) {
                const choice = chunk.choices?.[0];
                const deltaText = choice?.delta?.content;
                const finishReason = choice?.finish_reason ?? null;
                if (deltaText || finishReason) {
                    yield {
                        ...(deltaText ? { contentDelta: deltaText } : {}),
                        finishReason,
                    };
                }
            }
        }
        catch (err) {
            throw normalizeGroqError(err);
        }
        finally {
            clearTimeout(timeoutHandle);
        }
    }
}
const liveAdapter = new LiveGroqClient();
export function getGroqClient() {
    return testOverrideAdapter || liveAdapter;
}
//# sourceMappingURL=groq-client.js.map