import prisma from '../../config/prisma.js';
import { getAiConfig } from '../../config/ai.js';
import type { AssistantActorRole, ToolActorContext } from '../chatbot-tools/types.js';
import type { SupportedAiLanguage } from './intent-classifier.js';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
  createdAt: Date;
}

export interface AssistantRuntimeContext {
  actor: ToolActorContext;
  userFullName: string | null;
  defaultCity: string | null;
  carriedLocation: string | null;
  carriedProduct: string | null;
  history: ConversationTurn[];
}

const KNOWN_CITIES = [
  'Addis Ababa',
  'Adama',
  'Hawassa',
  'Bahir Dar',
  'Mekelle',
  'Jimma',
  'Dire Dawa',
  'Mojo',
  'Bishoftu',
  'Gondar',
  'Shashamane',
] as const;

export function extractCarriedContextFromHistory(
  turns: Array<{ role: string; content: string }>
): { carriedLocation: string | null; carriedProduct: string | null } {
  let carriedLocation: string | null = null;
  let carriedProduct: string | null = null;

  for (let i = turns.length - 1; i >= 0; i--) {
    const text = turns[i]?.content || '';
    if (!carriedLocation) {
      for (const city of KNOWN_CITIES) {
        if (text.toLowerCase().includes(city.toLowerCase())) {
          carriedLocation = city;
          break;
        }
      }
    }
    if (!carriedProduct) {
      const prodMatch = text.match(
        /\b(tomato(?:es)?|potato(?:es)?|onion(?:s)?|teff|maize|wheat|coffee|avocado(?:s)?|banana(?:s)?|carrot(?:s)?|cabbage|garlic|pepper(?:s)?|honey|milk|eggs?)\b/i
      );
      if (prodMatch?.[1]) {
        carriedProduct = prodMatch[1].toLowerCase();
      }
    }
    if (carriedLocation && carriedProduct) break;
  }

  return { carriedLocation, carriedProduct };
}

function normalizeRole(rawRole?: string | null): AssistantActorRole {
  if (
    rawRole === 'BUYER' ||
    rawRole === 'FARMER' ||
    rawRole === 'DELIVERY_WORKER' ||
    rawRole === 'ADMIN' ||
    rawRole === 'SUPERADMIN'
  ) {
    return rawRole;
  }
  return 'GUEST';
}

export async function resolveAssistantContext(params: {
  authUserId?: string | null | undefined;
  authRole?: string | null | undefined;
  conversationId?: string | null | undefined;
  requestedLanguage?: SupportedAiLanguage | undefined;
}): Promise<AssistantRuntimeContext> {
  const cfg = getAiConfig();

  if (!params.authUserId) {
    return {
      actor: {
        userId: null,
        role: 'GUEST',
        language: params.requestedLanguage || 'en',
      },
      userFullName: null,
      defaultCity: null,
      carriedLocation: null,
      carriedProduct: null,
      history: [],
    };
  }

  // Re-verify authoritative identity & role directly from PostgreSQL
  const user = await prisma.user.findUnique({
    where: { id: params.authUserId },
    select: {
      id: true,
      fullName: true,
      role: true,
      isActive: true,
      userProfile: { select: { preferredLanguage: true } },
      farmerProfile: { select: { region: true, market: { select: { city: { select: { name: true } } } } } },
      buyerAddresses: {
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: { city: true },
      },
    },
  });

  if (!user || !user.isActive) {
    return {
      actor: { userId: null, role: 'GUEST', language: 'en' },
      userFullName: null,
      defaultCity: null,
      carriedLocation: null,
      carriedProduct: null,
      history: [],
    };
  }

  const authoritativeRole = normalizeRole(user.role);
  const savedLang = user.userProfile?.preferredLanguage;
  const effectiveLang: SupportedAiLanguage =
    params.requestedLanguage ||
    (savedLang === 'am' || savedLang === 'om' ? savedLang : 'en');

  const defaultCity =
    user.buyerAddresses?.[0]?.city ||
    user.farmerProfile?.market?.city?.name ||
    user.farmerProfile?.region ||
    null;

  let history: ConversationTurn[] = [];
  if (params.conversationId) {
    // Strictly enforce conversation ownership
    const conv = await prisma.aiChatConversation.findFirst({
      where: { id: params.conversationId, userId: user.id },
      select: { id: true },
    });
    if (conv) {
      const msgs = await prisma.aiChatMessage.findMany({
        where: {
          conversationId: conv.id,
          role: { in: ['USER', 'ASSISTANT'] },
        },
        orderBy: { createdAt: 'desc' },
        take: cfg.maxConversationHistory,
        select: { role: true, content: true, createdAt: true },
      });
      history = msgs.reverse().map((m) => ({
        role: m.role === 'USER' ? 'user' : 'assistant',
        content: m.content,
        createdAt: m.createdAt,
      }));
    }
  }

  const { carriedLocation, carriedProduct } = extractCarriedContextFromHistory(history);

  return {
    actor: {
      userId: user.id,
      role: authoritativeRole,
      language: effectiveLang,
    },
    userFullName: user.fullName,
    defaultCity,
    carriedLocation: carriedLocation || defaultCity,
    carriedProduct,
    history,
  };
}
