import { Groq } from 'groq-sdk';
import { getAiConfig } from '../../config/ai.js';
import { AppError } from '../../utils/errors.js';

type GroqClientInstance = InstanceType<typeof Groq>;
type SdkCreateParams = Parameters<GroqClientInstance['chat']['completions']['create']>[0];
type SdkMessagesParam = SdkCreateParams['messages'];
type SdkToolsParam = NonNullable<SdkCreateParams['tools']>;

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

export class AiServiceUnavailableError extends AppError {
  constructor(
    message = 'The AI assistant is temporarily unavailable. Marketplace features continue operating normally.',
    code = 'AI_UNAVAILABLE',
    statusCode = 503
  ) {
    super({
      message,
      statusCode,
      code,
      category: 'SERVER',
    });
  }
}

let testOverrideAdapter: GroqClientAdapter | null = null;
let cachedSdkKey: string | null = null;
let cachedSdkInstance: GroqClientInstance | null = null;

export function __setGroqClientForTesting(adapter: GroqClientAdapter | null): void {
  testOverrideAdapter = adapter;
}

function getSdkInstance(): GroqClientInstance {
  const cfg = getAiConfig();
  if (!cfg.groqApiKey) {
    throw new AiServiceUnavailableError(
      'AI assistant is not configured on this server (missing GROQ_API_KEY). Core marketplace features remain fully available.',
      'AI_NOT_CONFIGURED',
      503
    );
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number | undefined): boolean {
  return status === 429 || (typeof status === 'number' && status >= 500 && status <= 599);
}

function normalizeGroqError(err: unknown): AiServiceUnavailableError {
  if (err instanceof AiServiceUnavailableError) return err;
  const anyErr = err as { status?: number; code?: string; name?: string; message?: string };
  const status = typeof anyErr?.status === 'number' ? anyErr.status : 503;

  // Log server-side cleanly without exposing keys or full provider payload to clients
  console.error('[GroqClient Error]', {
    status,
    name: anyErr?.name || 'Error',
    code: anyErr?.code || 'GROQ_ERROR',
    message: anyErr?.message ? String(anyErr.message).slice(0, 240) : 'Unknown Groq error',
  });

  if (anyErr?.name === 'AbortError' || anyErr?.code === 'ETIMEDOUT') {
    return new AiServiceUnavailableError(
      'The AI assistant took too long to respond. Please try again in a moment.',
      'AI_TIMEOUT',
      504
    );
  }
  if (status === 429) {
    return new AiServiceUnavailableError(
      'The AI assistant is handling high traffic right now. Please wait a few seconds and retry.',
      'AI_RATE_LIMITED',
      429
    );
  }
  if (status === 401 || status === 403 || status === 404) {
    return new AiServiceUnavailableError(
      'The AI provider configuration needs attention. Please use Marketplace search or contact Support.',
      'AI_CONFIG_ERROR',
      503
    );
  }
  return new AiServiceUnavailableError();
}

function mapSdkMessages(messages: GroqChatMessage[]): SdkMessagesParam {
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
          type: 'function' as const,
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

class LiveGroqClient implements GroqClientAdapter {
  async chatCompletion(req: GroqCompletionRequest): Promise<GroqCompletionResponse> {
    const cfg = getAiConfig();
    const client = getSdkInstance();

    let lastError: unknown;
    for (let attempt = 0; attempt <= 2; attempt++) {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), cfg.groqTimeoutMs);
      try {
        const completion = await client.chat.completions.create(
          {
            model: cfg.groqModel,
            messages: mapSdkMessages(req.messages),
            temperature: req.temperature ?? cfg.groqTemperature,
            max_tokens: req.maxTokens ?? cfg.groqMaxTokens,
            ...(req.tools && req.tools.length > 0
              ? {
                  tools: req.tools as unknown as SdkToolsParam,
                  tool_choice: req.toolChoice ?? 'auto',
                }
              : {}),
          },
          { signal: controller.signal }
        );
        clearTimeout(timeoutHandle);

        const choice = completion.choices[0];
        const msg = choice?.message;
        const toolCalls: GroqToolCall[] = (msg?.tool_calls || []).map((tc) => ({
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
      } catch (err) {
        clearTimeout(timeoutHandle);
        lastError = err;
        const status = (err as { status?: number; name?: string })?.status;
        const isAbort = (err as { name?: string })?.name === 'AbortError';
        if (attempt < 2 && (isRetryableStatus(status) || isAbort)) {
          await sleep(250 * Math.pow(2, attempt));
          continue;
        }
        throw normalizeGroqError(err);
      }
    }
    throw normalizeGroqError(lastError);
  }

  async *chatCompletionStream(req: GroqCompletionRequest): AsyncIterable<GroqStreamDelta> {
    const cfg = getAiConfig();
    const client = getSdkInstance();
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), cfg.groqTimeoutMs);

    try {
      const stream = await client.chat.completions.create(
        {
          model: cfg.groqModel,
          messages: mapSdkMessages(req.messages),
          temperature: req.temperature ?? cfg.groqTemperature,
          max_tokens: req.maxTokens ?? cfg.groqMaxTokens,
          stream: true,
        },
        { signal: controller.signal }
      );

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
    } catch (err) {
      throw normalizeGroqError(err);
    } finally {
      clearTimeout(timeoutHandle);
    }
  }
}

const liveAdapter = new LiveGroqClient();

export function getGroqClient(): GroqClientAdapter {
  return testOverrideAdapter || liveAdapter;
}
