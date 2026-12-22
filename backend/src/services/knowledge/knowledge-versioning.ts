import prisma from '../../config/prisma.js';
import { getAiConfig } from '../../config/ai.js';
import { cacheService } from '../../config/redis.js';
import { computeContentHash } from './document-chunker.js';

export const KNOWLEDGE_CACHE_EPOCH_KEY = 'ai:knowledge:epoch';

export function buildKnowledgeVersionSeed(params: {
  title: string;
  category: string;
  language: string;
  version: string;
  sourcePath: string;
  allowedRoles?: readonly string[] | undefined;
}): string {
  const cfg = getAiConfig();
  return JSON.stringify({
    title: params.title,
    category: params.category,
    language: params.language,
    version: params.version,
    sourcePath: params.sourcePath,
    allowedRoles: params.allowedRoles ?? [],
    embeddingProvider: cfg.embeddingProvider,
    embeddingModel: cfg.embeddingProvider === 'local_hybrid' ? 'local_hybrid_384' : cfg.embeddingModel,
    embeddingDimensions: cfg.embeddingDimensions,
    chunkSize: cfg.chunkSize,
    chunkOverlap: cfg.chunkOverlap,
  });
}

/**
 * Computes a version fingerprint combining normalized content + model/chunking configuration.
 * Ensures modifying docs, changing the embedding model, or updating chunking triggers re-indexing.
 */
export function computeDocumentFingerprint(
  normalizedText: string,
  meta: {
    title: string;
    category: string;
    language: string;
    version: string;
    sourcePath: string;
    allowedRoles?: readonly string[] | undefined;
  }
): string {
  return computeContentHash(normalizedText, buildKnowledgeVersionSeed(meta));
}

export async function bumpKnowledgeCacheEpoch(): Promise<void> {
  await cacheService.set(KNOWLEDGE_CACHE_EPOCH_KEY, String(Date.now()), 86_400 * 7);
}

/**
 * Excludes or deletes documents that were rejected, missing, or retired from the approved catalog.
 */
export async function removeRetiredOrUnapprovedDocs(activeSlugs: string[]): Promise<number> {
  if (activeSlugs.length === 0) return 0;
  const deleted = await prisma.knowledgeDocument.deleteMany({
    where: {
      OR: [
        { sourcePath: { startsWith: 'docs/' }, slug: { notIn: activeSlugs } },
        { isApproved: false, sourcePath: { startsWith: 'docs/' } },
      ],
    },
  });
  return deleted.count;
}
