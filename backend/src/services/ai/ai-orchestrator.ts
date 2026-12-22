import { getAiConfig } from '../../config/ai.js';
import { getGroqClient, type GroqChatMessage } from './groq-client.js';
import { classifyIntent, type SupportedAiLanguage } from './intent-classifier.js';
import { resolveAssistantContext } from './context-manager.js';
import { buildAssistantMessages } from './prompt-builder.js';
import { sanitizeAssistantOutput } from './response-validator.js';
import { retrieveKnowledge, type KnowledgeSourceReference } from '../knowledge/knowledge-retrieval.js';
import { executeAuthorizedTool, getAllowedToolDefinitions } from '../chatbot-tools/tool-registry.js';
import { conversationService } from '../chatbot/conversation.service.js';
import type { AssistantActorRole } from '../chatbot-tools/types.js';

export interface AssistantTurnInput {
  authUserId?: string | null | undefined;
  authRole?: string | null | undefined;
  message: string;
  conversationId?: string | null | undefined;
  language?: SupportedAiLanguage | undefined;
}

export interface AssistantTurnResult {
  conversationId: string | null;
  messageId: string | null;
  reply: string;
  language: SupportedAiLanguage;
  intent: string;
  role: AssistantActorRole;
  toolsUsed: string[];
  sourceReferences: KnowledgeSourceReference[];
  retrievedAt?: string | undefined;
  model: string;
  createdAt: string;
}

const ROLE_SUGGESTIONS: Record<AssistantActorRole, Record<SupportedAiLanguage, string[]>> = {
  GUEST: {
    en: [
      'How do I register and verify an account?',
      'Which agricultural products are available in Addis Ababa?',
      'What payment methods does AgriMarket support?',
      'How do fixed-price inter-city deliveries work?',
    ],
    am: [
      'እንዴት መመዝገብ እና መለያዬን ማረጋገጥ እችላለሁ?',
      'በአዲስ አበባ ምን ምርቶች ይገኛሉ?',
      'AgriMarket የትኞቹን የክፍያ ዘዴዎች ይደግፋል?',
    ],
    om: [
      'Akkamitti galmaa’ee herrega koo mirkaneessuu danda’a?',
      'Finfinnee keessatti oomishni qonnaa maal fa’i argamu?',
      'AgriMarket mala kaffaltii kam deeggara?',
    ],
  },
  BUYER: {
    en: [
      'What is the status of my latest order?',
      'Which products are available in Addis Ababa?',
      'What farmers are selling tomatoes near my location?',
      'How can I review a completed order?',
    ],
    am: [
      'የመጨረሻው ትዕዛዜ ሁኔታ ምን ላይ ነው?',
      'በአቅራቢያዬ ቲማቲም የሚሸጡ ገበሬዎች እነማን ናቸው?',
      'የተጠናቀቀ ትዕዛዝን እንዴት መገምገም እችላለሁ?',
    ],
    om: [
      'Haalli ajaja koo isa dhumaa maal irra jira?',
      'Naannoo kootti qonnaan bultoonni timaatimii gurguran eenyu?',
      'Ajaja xumurame akkamittiin madaaluu danda’a?',
    ],
  },
  FARMER: {
    en: [
      'How many active products do I have?',
      'Which of my products are running low?',
      'How many orders are awaiting confirmation?',
      'How do farmer verification and payouts work?',
    ],
    am: [
      'ስንት ንቁ ምርቶች አሉኝ?',
      'የትኞቹ ምርቶቼ ክምችታቸው እያለቀ ነው?',
      'ስንት ትዕዛዞች ማረጋገጫ እየጠበቁ ነው?',
    ],
    om: [
      'Oomishaalee hojii irra jiran meeqan qaba?',
      'Oomishaalee koo keessaa kamtu kuusaa hir’achaa jira?',
      'Ajaja meeqatu mirkaneessa eeggachaa jira?',
    ],
  },
  DELIVERY_WORKER: {
    en: [
      'Do I have any assigned deliveries?',
      'What is the status of my active delivery?',
      'What should I do when a delivery cannot be completed?',
      'How do OTP handover verification and COD reconciliation work?',
    ],
    am: [
      'የተመደበልኝ አቅርቦት አለ?',
      'በሂደት ላይ ያለው አቅርቦቴ ሁኔታ ምን ላይ ነው?',
      'አቅርቦት ካልተሳካ ምን ማድረግ አለብኝ?',
    ],
    om: [
      'Geejjibni naaf ramadame jiraa?',
      'Haalli geejjiba koo amma hojii irra jiruu maal fakkaata?',
      'Yoo geejjibni xumuramuu dadhabe maal gochuun qaba?',
    ],
  },
  ADMIN: {
    en: [
      'How many users are registered?',
      'How many farmers are awaiting verification?',
      'What are the current order and delivery statistics?',
      'How are inter-city delivery disputes resolved?',
    ],
    am: [
      'ስንት ተጠቃሚዎች ተመዝግበዋል?',
      'ስንት ገበሬዎች ማረጋገጫ እየጠበቁ ነው?',
      'የአሁኑ የትዕዛዝ እና የአቅርቦት ስታቲስቲክስ ምን ይመስላል?',
    ],
    om: [
      'Fayyadamtoonni meeqatu galmaa’aniiru?',
      'Qonnaan bultoota meeqatu mirkaneessa eeggachaa jira?',
      'Istaatistiksiin ajajaafi geejjibaa ammaa maal fakkaata?',
    ],
  },
  SUPERADMIN: {
    en: [
      'How many users are registered across all roles?',
      'How many farmers are awaiting verification?',
      'What are the current order and delivery statistics?',
      'How does SuperAdmin governance configure pricing rules?',
    ],
    am: [
      'ስንት ተጠቃሚዎች ተመዝግበዋል?',
      'ስንት ገበሬዎች ማረጋገጫ እየጠበቁ ነው?',
      'የአሁኑ የትዕዛዝ እና የአቅርቦት ስታቲስቲክስ ምን ይመስላል?',
    ],
    om: [
      'Fayyadamtoonni meeqatu galmaa’aniiru?',
      'Qonnaan bultoota meeqatu mirkaneessa eeggachaa jira?',
      'Istaatistiksiin ajajaafi geejjibaa ammaa maal fakkaata?',
    ],
  },
};

export function getSuggestedQuestions(role: AssistantActorRole, language: SupportedAiLanguage): string[] {
  return ROLE_SUGGESTIONS[role]?.[language] || ROLE_SUGGESTIONS.GUEST.en;
}

async function runToolExecutionLoop(params: {
  messages: GroqChatMessage[];
  actor: Parameters<typeof getAllowedToolDefinitions>[0];
  enableTools: boolean;
}): Promise<{
  finalContent: string;
  toolsUsed: string[];
  retrievedAt?: string | undefined;
  model: string;
}> {
  const cfg = getAiConfig();
  const groq = getGroqClient();
  const tools = params.enableTools ? getAllowedToolDefinitions(params.actor) : [];

  const workingMessages: GroqChatMessage[] = [...params.messages];
  const toolsUsedSet = new Set<string>();
  let latestRetrievedAt: string | undefined;
  let lastModel = cfg.groqModel;

  for (let round = 0; round < cfg.maxToolIterations; round++) {
    const completion = await groq.chatCompletion({
      messages: workingMessages,
      tools: tools.length > 0 ? tools : undefined,
      toolChoice: tools.length > 0 ? 'auto' : undefined,
    });
    lastModel = completion.model;

    if (!completion.toolCalls || completion.toolCalls.length === 0) {
      return {
        finalContent: completion.content,
        toolsUsed: Array.from(toolsUsedSet),
        retrievedAt: latestRetrievedAt,
        model: lastModel,
      };
    }

    workingMessages.push({
      role: 'assistant',
      content: completion.content || null,
      tool_calls: completion.toolCalls,
    });

    for (const tc of completion.toolCalls) {
      const outcome = await executeAuthorizedTool(tc.function.name, tc.function.arguments, params.actor);
      toolsUsedSet.add(tc.function.name);
      latestRetrievedAt = outcome.retrievedAt;
      workingMessages.push({
        role: 'tool',
        tool_call_id: tc.id,
        name: tc.function.name,
        content: JSON.stringify(outcome),
      });
    }
  }

  // Final synthesis turn with tools disabled to guarantee a clean text response
  const finalCompletion = await groq.chatCompletion({
    messages: workingMessages,
    toolChoice: 'none',
  });

  return {
    finalContent: finalCompletion.content,
    toolsUsed: Array.from(toolsUsedSet),
    retrievedAt: latestRetrievedAt,
    model: finalCompletion.model || lastModel,
  };
}

export async function runAssistantTurn(input: AssistantTurnInput): Promise<AssistantTurnResult> {
  const runtime = await resolveAssistantContext({
    authUserId: input.authUserId,
    authRole: input.authRole,
    conversationId: input.conversationId,
    requestedLanguage: input.language,
  });

  const intent = classifyIntent({
    message: input.message,
    profileLanguage: runtime.actor.language,
    explicitLanguage: input.language,
    hasConversationContext: runtime.history.length > 0,
  });

  const ragQuery =
    runtime.carriedLocation && !input.message.toLowerCase().includes(runtime.carriedLocation.toLowerCase())
      ? `${input.message} ${runtime.carriedLocation}`
      : input.message;

  const knowledgeResult =
    intent.requiresDocumentation
      ? await retrieveKnowledge({
          query: ragQuery,
          language: intent.language,
          role: runtime.actor.role,
        })
      : { chunks: [], sourceReferences: [], searchMode: 'fts_cosine_hybrid' as const, fromCache: false };

  const messages = buildAssistantMessages({
    userMessage: input.message,
    runtime,
    intent,
    knowledgeChunks: knowledgeResult.chunks,
  });

  // Never allow tool calls on prompt-injection probes or pure documentation/greeting queries
  const allowTools = !intent.suspiciousPromptInjection && intent.requiresLiveData;

  const result = await runToolExecutionLoop({
    messages,
    actor: runtime.actor,
    enableTools: allowTools,
  });

  const validated = sanitizeAssistantOutput(
    result.finalContent,
    intent.language,
    knowledgeResult.sourceReferences
  );

  let savedConversationId: string | null = runtime.actor.userId ? input.conversationId || null : null;
  let savedMessageId: string | null = null;
  let createdAt = new Date().toISOString();

  if (runtime.actor.userId) {
    const saved = await conversationService.appendExchange({
      conversationId: input.conversationId,
      userId: runtime.actor.userId,
      roleSnapshot: runtime.actor.role,
      language: intent.language,
      userContent: input.message.trim(),
      assistantContent: validated.content,
      sourceReferences: validated.sourceReferences,
      toolsUsed: result.toolsUsed,
      retrievedAt: result.retrievedAt,
    });
    savedConversationId = saved.conversationId;
    savedMessageId = saved.assistantMessage.id;
    createdAt = saved.assistantMessage.createdAt.toISOString();
  }

  return {
    conversationId: savedConversationId,
    messageId: savedMessageId,
    reply: validated.content,
    language: intent.language,
    intent: intent.intent,
    role: runtime.actor.role,
    toolsUsed: result.toolsUsed,
    sourceReferences: validated.sourceReferences,
    ...(result.retrievedAt ? { retrievedAt: result.retrievedAt } : {}),
    model: result.model,
    createdAt,
  };
}

export interface StreamEventCallbacks {
  onMeta: (meta: {
    conversationId: string | null;
    language: SupportedAiLanguage;
    intent: string;
    role: AssistantActorRole;
    toolsUsed: string[];
    sourceReferences: KnowledgeSourceReference[];
    retrievedAt?: string | undefined;
  }) => void;
  onToken: (token: string) => void;
  onDone: (final: AssistantTurnResult) => void;
}

/**
 * Streams assistant answer tokens cleanly over SSE after tool-calling & RAG resolution complete.
 */
export async function streamAssistantTurn(
  input: AssistantTurnInput,
  callbacks: StreamEventCallbacks
): Promise<AssistantTurnResult> {
  const cfg = getAiConfig();
  const groq = getGroqClient();

  const runtime = await resolveAssistantContext({
    authUserId: input.authUserId,
    authRole: input.authRole,
    conversationId: input.conversationId,
    requestedLanguage: input.language,
  });

  const intent = classifyIntent({
    message: input.message,
    profileLanguage: runtime.actor.language,
    explicitLanguage: input.language,
    hasConversationContext: runtime.history.length > 0,
  });

  const ragQuery =
    runtime.carriedLocation && !input.message.toLowerCase().includes(runtime.carriedLocation.toLowerCase())
      ? `${input.message} ${runtime.carriedLocation}`
      : input.message;

  const knowledgeResult =
    intent.requiresDocumentation
      ? await retrieveKnowledge({
          query: ragQuery,
          language: intent.language,
          role: runtime.actor.role,
        })
      : { chunks: [], sourceReferences: [], searchMode: 'fts_cosine_hybrid' as const, fromCache: false };

  const messages = buildAssistantMessages({
    userMessage: input.message,
    runtime,
    intent,
    knowledgeChunks: knowledgeResult.chunks,
  });

  const allowTools = !intent.suspiciousPromptInjection && intent.requiresLiveData;
  const tools = allowTools ? getAllowedToolDefinitions(runtime.actor) : [];

  const workingMessages: GroqChatMessage[] = [...messages];
  const toolsUsedSet = new Set<string>();
  let latestRetrievedAt: string | undefined;
  let preResolvedText: string | null = null;
  let usedModel = cfg.groqModel;

  // Step 1: Resolve up to maxToolIterations non-streamed if tools are enabled so tool execution happens deterministically
  if (tools.length > 0) {
    for (let round = 0; round < cfg.maxToolIterations; round++) {
      const probe = await groq.chatCompletion({
        messages: workingMessages,
        tools,
        toolChoice: 'auto',
      });
      usedModel = probe.model;

      if (!probe.toolCalls || probe.toolCalls.length === 0) {
        preResolvedText = probe.content;
        break;
      }

      workingMessages.push({
        role: 'assistant',
        content: probe.content || null,
        tool_calls: probe.toolCalls,
      });

      for (const tc of probe.toolCalls) {
        const outcome = await executeAuthorizedTool(tc.function.name, tc.function.arguments, runtime.actor);
        toolsUsedSet.add(tc.function.name);
        latestRetrievedAt = outcome.retrievedAt;
        workingMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.function.name,
          content: JSON.stringify(outcome),
        });
      }
    }
  }

  const toolsUsed = Array.from(toolsUsedSet);
  callbacks.onMeta({
    conversationId: input.conversationId || null,
    language: intent.language,
    intent: intent.intent,
    role: runtime.actor.role,
    toolsUsed,
    sourceReferences: knowledgeResult.sourceReferences,
    retrievedAt: latestRetrievedAt,
  });

  let rawStreamed = '';
  if (preResolvedText !== null) {
    rawStreamed = preResolvedText;
    // Emit clean progressive chunks so SSE consumers receive token-by-token rendering consistently
    const chunkSize = 24;
    for (let i = 0; i < rawStreamed.length; i += chunkSize) {
      callbacks.onToken(rawStreamed.slice(i, i + chunkSize));
    }
  } else {
    for await (const delta of groq.chatCompletionStream({
      messages: workingMessages,
      toolChoice: 'none',
    })) {
      if (delta.contentDelta) {
        rawStreamed += delta.contentDelta;
        callbacks.onToken(delta.contentDelta);
      }
    }
  }

  const validated = sanitizeAssistantOutput(
    rawStreamed,
    intent.language,
    knowledgeResult.sourceReferences
  );

  let savedConversationId: string | null = runtime.actor.userId ? input.conversationId || null : null;
  let savedMessageId: string | null = null;
  let createdAt = new Date().toISOString();

  if (runtime.actor.userId) {
    const saved = await conversationService.appendExchange({
      conversationId: input.conversationId,
      userId: runtime.actor.userId,
      roleSnapshot: runtime.actor.role,
      language: intent.language,
      userContent: input.message.trim(),
      assistantContent: validated.content,
      sourceReferences: validated.sourceReferences,
      toolsUsed,
      retrievedAt: latestRetrievedAt,
    });
    savedConversationId = saved.conversationId;
    savedMessageId = saved.assistantMessage.id;
    createdAt = saved.assistantMessage.createdAt.toISOString();
  }

  const finalResult: AssistantTurnResult = {
    conversationId: savedConversationId,
    messageId: savedMessageId,
    reply: validated.content,
    language: intent.language,
    intent: intent.intent,
    role: runtime.actor.role,
    toolsUsed,
    sourceReferences: validated.sourceReferences,
    ...(latestRetrievedAt ? { retrievedAt: latestRetrievedAt } : {}),
    model: usedModel,
    createdAt,
  };

  callbacks.onDone(finalResult);
  return finalResult;
}
