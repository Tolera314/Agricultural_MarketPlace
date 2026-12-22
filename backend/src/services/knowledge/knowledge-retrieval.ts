import crypto from 'crypto';
import prisma from '../../config/prisma.js';
import { getAiConfig } from '../../config/ai.js';
import { cacheService } from '../../config/redis.js';
import {
  cosineSimilarity,
  formatPgVectorLiteral,
  generateSingleEmbedding,
} from './embedding-provider.js';
import { detectPgVectorExtension, KNOWLEDGE_CACHE_EPOCH_KEY } from './knowledge-ingestion.js';
import type { AssistantActorRole } from '../chatbot-tools/types.js';

function isChunkAllowedForRole(metadata: unknown, actorRole?: AssistantActorRole): boolean {
  if (!metadata || typeof metadata !== 'object') return true;
  const allowed = (metadata as { allowedRoles?: unknown }).allowedRoles;
  if (!Array.isArray(allowed) || allowed.length === 0) return true;
  if (!actorRole) return false;
  return allowed.includes(actorRole);
}

function toSafePublicSourceLabel(title: string, sectionHeading: string | null): string {
  const cleanTitle = (title || 'AgriMarket Guide').replace(/\bdocs\/[^\s#]+#?/gi, '').trim();
  const cleanSection = (sectionHeading || '').replace(/[*`]/g, '').trim();
  return cleanSection && cleanSection !== cleanTitle ? `${cleanTitle} · ${cleanSection}` : cleanTitle;
}

export interface RetrievedKnowledgeChunk {
  id: string;
  documentId: string;
  title: string;
  sectionHeading: string | null;
  category: string;
  language: string;
  version: string;
  sourceReference: string;
  content: string;
  score: number;
}

export interface KnowledgeSourceReference {
  title: string;
  sectionHeading: string | null;
  sourceReference: string;
  language: string;
  version: string;
  score: number;
}

export interface KnowledgeSearchResult {
  chunks: RetrievedKnowledgeChunk[];
  sourceReferences: KnowledgeSourceReference[];
  searchMode: 'pgvector_hybrid' | 'fts_cosine_hybrid';
  fromCache: boolean;
}

let cachedPgVectorAvailability: { checkedAt: number; available: boolean } | null = null;

async function isPgVectorReady(): Promise<boolean> {
  const now = Date.now();
  if (cachedPgVectorAvailability && now - cachedPgVectorAvailability.checkedAt < 60_000) {
    return cachedPgVectorAvailability.available;
  }
  const available = await detectPgVectorExtension();
  cachedPgVectorAvailability = { checkedAt: now, available };
  return available;
}

export function resetRetrievalCachesForTests(): void {
  cachedPgVectorAvailability = null;
}

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function computeKeywordOverlap(tokens: string[], chunkText: string, titleText: string): number {
  if (tokens.length === 0) return 0;
  const hay = chunkText.toLowerCase();
  const titleLower = titleText.toLowerCase();
  let matched = 0;
  let titleHits = 0;
  for (const tok of tokens) {
    if (hay.includes(tok)) matched += 1;
    if (titleLower.includes(tok)) titleHits += 1;
  }
  return Math.min(1, matched / tokens.length + (titleHits / tokens.length) * 0.25);
}

/**
 * Runtime semantic + FTS retriever over ONLY approved, active KnowledgeDocuments.
 * Strict separation from ingestion; never executes dynamic SQL built from user input.
 */
export async function retrieveKnowledge(params: {
  query: string;
  language?: 'en' | 'am' | 'om';
  role?: AssistantActorRole | undefined;
  topK?: number;
  minScore?: number;
  category?: string;
}): Promise<KnowledgeSearchResult> {
  const cfg = getAiConfig();
  const cleanQuery = params.query.trim();
  const topK = Math.min(10, Math.max(1, params.topK ?? cfg.ragTopK));
  const minScore = params.minScore ?? cfg.ragMinScore;
  const preferredLang = params.language || 'en';
  const roleScope = params.role || 'GUEST';

  if (!cleanQuery) {
    return { chunks: [], sourceReferences: [], searchMode: 'fts_cosine_hybrid', fromCache: false };
  }

  const epoch = (await cacheService.get<string>(KNOWLEDGE_CACHE_EPOCH_KEY)) || '0';
  const queryDigest = crypto.createHash('sha256').update(cleanQuery.toLowerCase()).digest('hex').slice(0, 24);
  const cacheKey = `rag:v${epoch}:${roleScope}:${preferredLang}:${params.category || 'all'}:${topK}:${minScore}:${queryDigest}`;

  const cached = await cacheService.get<Omit<KnowledgeSearchResult, 'fromCache'>>(cacheKey);
  if (cached && Array.isArray(cached.chunks)) {
    return { ...cached, fromCache: true };
  }

  const queryVec = await generateSingleEmbedding(cleanQuery, 'retrieval.query');
  const tokens = tokenizeQuery(cleanQuery);
  const pgvectorReady = await isPgVectorReady();

  let candidates: RetrievedKnowledgeChunk[] = [];
  let searchMode: KnowledgeSearchResult['searchMode'] = 'fts_cosine_hybrid';

  if (pgvectorReady && queryVec.length === 384) {
    searchMode = 'pgvector_hybrid';
    const vectorLiteral = formatPgVectorLiteral(queryVec);
    const categoryFilter = params.category?.trim() || null;

    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        documentId: string;
        title: string;
        sectionHeading: string | null;
        category: string;
        language: string;
        version: string;
        sourceReference: string;
        content: string;
        metadata: unknown;
        vecScore: number;
        ftsScore: number;
      }>
    >`
      SELECT
        kc."id",
        kc."documentId",
        kc."title",
        kc."sectionHeading",
        kc."category",
        kc."language",
        kc."version",
        kc."sourceReference",
        kc."content",
        kc."metadata",
        COALESCE(1 - (kc."embedding_vector" <=> ${vectorLiteral}::vector), 0) AS "vecScore",
        COALESCE(ts_rank_cd(kc."search_vector", plainto_tsquery('simple', ${cleanQuery})), 0) AS "ftsScore"
      FROM "knowledge_chunks" kc
      INNER JOIN "knowledge_documents" kd ON kd."id" = kc."documentId"
      WHERE kd."isApproved" = true
        AND kd."isActive" = true
        AND kc."embedding_vector" IS NOT NULL
        AND (${categoryFilter}::text IS NULL OR kc."category" = ${categoryFilter})
      ORDER BY
        (
          COALESCE(1 - (kc."embedding_vector" <=> ${vectorLiteral}::vector), 0) * 0.68
          + LEAST(1.0, COALESCE(ts_rank_cd(kc."search_vector", plainto_tsquery('simple', ${cleanQuery})), 0)) * 0.32
          + CASE WHEN kc."language" = ${preferredLang} THEN 0.08 ELSE 0 END
        ) DESC
      LIMIT ${topK * 4}
    `;

    candidates = rows
      .filter((r) => isChunkAllowedForRole(r.metadata, params.role))
      .map((r) => {
      const lexical = computeKeywordOverlap(tokens, r.content, `${r.title} ${r.sectionHeading || ''}`);
      const langBoost = r.language === preferredLang ? 0.08 : r.language === 'en' ? 0.02 : 0;
      const ftsNorm = Math.min(1, Number(r.ftsScore || 0));
      const vecNorm = Math.max(0, Number(r.vecScore || 0));
      const combined = Number((vecNorm * 0.52 + ftsNorm * 0.25 + lexical * 0.23 + langBoost).toFixed(4));
      return {
        id: r.id,
        documentId: r.documentId,
        title: r.title,
        sectionHeading: r.sectionHeading,
        category: r.category,
        language: r.language,
        version: r.version,
        sourceReference: toSafePublicSourceLabel(r.title, r.sectionHeading),
        content: r.content,
        score: combined,
      };
    });
  } else {
    // Portable fallback: query ONLY approved, active KnowledgeDocuments + compute normalized cosine + lexical score
    const rows = await prisma.knowledgeChunk.findMany({
      where: {
        document: { isApproved: true, isActive: true },
        ...(params.category ? { category: params.category } : {}),
      },
      select: {
        id: true,
        documentId: true,
        title: true,
        sectionHeading: true,
        category: true,
        language: true,
        version: true,
        sourceReference: true,
        content: true,
        metadata: true,
        embedding: true,
      },
    });

    candidates = rows
      .filter((r) => isChunkAllowedForRole(r.metadata, params.role))
      .map((r) => {
      const vecScore = Math.max(0, cosineSimilarity(queryVec, r.embedding || []));
      const lexical = computeKeywordOverlap(tokens, r.content, `${r.title} ${r.sectionHeading || ''}`);
      const langBoost = r.language === preferredLang ? 0.08 : r.language === 'en' ? 0.02 : 0;
      const combined = Number((vecScore * 0.6 + lexical * 0.4 + langBoost).toFixed(4));
      return {
        id: r.id,
        documentId: r.documentId,
        title: r.title,
        sectionHeading: r.sectionHeading,
        category: r.category,
        language: r.language,
        version: r.version,
        sourceReference: toSafePublicSourceLabel(r.title, r.sectionHeading),
        content: r.content,
        score: combined,
      };
    });
  }

  const filtered = candidates
    .filter((c) => c.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  const seenRefs = new Set<string>();
  const sourceReferences: KnowledgeSourceReference[] = [];
  for (const chunk of filtered) {
    if (seenRefs.has(chunk.sourceReference)) continue;
    seenRefs.add(chunk.sourceReference);
    sourceReferences.push({
      title: chunk.title,
      sectionHeading: chunk.sectionHeading,
      sourceReference: chunk.sourceReference,
      language: chunk.language,
      version: chunk.version,
      score: chunk.score,
    });
  }

  const payload = { chunks: filtered, sourceReferences, searchMode };
  await cacheService.set(cacheKey, payload, 300);

  return { ...payload, fromCache: false };
}
