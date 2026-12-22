import prisma from '../../config/prisma.js';
import { getAiConfig } from '../../config/ai.js';
import type { AssistantActorRole } from '../chatbot-tools/types.js';
import { chunkKnowledgeDocument, normalizeDocumentText } from './document-chunker.js';
import {
  APPROVED_KNOWLEDGE_SOURCES,
  loadApprovedMarkdownDocument,
  resolveRepoRoot,
  type ApprovedKnowledgeSource,
} from './document-loader.js';
import { validateKnowledgeDocument } from './document-validator.js';
import { formatPgVectorLiteral, generateEmbeddings } from './embedding-service.js';
import {
  bumpKnowledgeCacheEpoch,
  computeDocumentFingerprint,
  KNOWLEDGE_CACHE_EPOCH_KEY,
  removeRetiredOrUnapprovedDocs,
} from './knowledge-versioning.js';

export {
  APPROVED_KNOWLEDGE_SOURCES,
  resolveRepoRoot,
  KNOWLEDGE_CACHE_EPOCH_KEY,
  bumpKnowledgeCacheEpoch,
};
export type { ApprovedKnowledgeSource };

export interface IngestionDocumentResult {
  slug: string;
  status: 'indexed' | 'skipped_unchanged' | 'missing_file' | 'rejected';
  chunkCount: number;
  version: string;
  contentHash?: string;
  reason?: string;
}

export interface IngestionSummary {
  totalSources: number;
  indexedCount: number;
  skippedCount: number;
  removedStaleCount: number;
  rejectedCount: number;
  pgvectorEnabled: boolean;
  results: IngestionDocumentResult[];
}

export async function detectPgVectorExtension(): Promise<boolean> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ active: boolean }>>(
      `SELECT (
         EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector')
         AND EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public'
             AND table_name = 'knowledge_chunks'
             AND column_name = 'embedding_vector'
         )
       ) AS active`
    );
    return Boolean(rows[0]?.active);
  } catch {
    return false;
  }
}

async function warmUpDatabaseConnection(maxAttempts = 3): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await prisma.$queryRawUnsafe('SELECT 1');
      return;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      }
    }
  }
  throw lastError;
}

/**
 * Validates and ingests a single approved knowledge document inside a transaction:
 * - Rejects unapproved/excluded/internal documents and removes prior chunks if rejected
 * - Skips unchanged content + model/chunk config via SHA-256 fingerprint
 * - Replaces chunks transactionally when modified or when embedding model changes
 * - Populates pgvector(384) HNSW column in small batches to avoid Neon timeouts
 */
export async function ingestSingleApprovedDocument(params: {
  slug: string;
  title: string;
  category: string;
  language: 'en' | 'am' | 'om';
  version: string;
  sourcePath: string;
  rawContent: string;
  allowedRoles?: readonly AssistantActorRole[] | undefined;
  isApproved?: boolean | undefined;
  indexedById?: string | undefined;
  forceReindex?: boolean | undefined;
  pgvectorAvailable?: boolean | undefined;
}): Promise<IngestionDocumentResult> {
  const validation = validateKnowledgeDocument({
    sourcePath: params.sourcePath,
    title: params.title,
    language: params.language,
    rawContent: params.rawContent,
    isApproved: params.isApproved,
  });

  if (!validation.ok) {
    // Rejected / unapproved / excluded doc: remove any stale chunks so retrieval never serves it
    await prisma.knowledgeDocument.deleteMany({ where: { slug: params.slug } }).catch(() => {});
    await bumpKnowledgeCacheEpoch();
    return {
      slug: params.slug,
      status: 'rejected',
      chunkCount: 0,
      version: params.version,
      reason: validation.reason,
    };
  }

  const cfg = getAiConfig();
  const normalized = normalizeDocumentText(params.rawContent);
  const contentHash = computeDocumentFingerprint(normalized, {
    title: params.title,
    category: params.category,
    language: params.language,
    version: params.version,
    sourcePath: params.sourcePath,
    allowedRoles: params.allowedRoles,
  });

  const existing = await prisma.knowledgeDocument.findUnique({
    where: { slug: params.slug },
    select: { id: true, contentHash: true, chunkCount: true, isApproved: true, isActive: true, version: true },
  });

  if (
    !params.forceReindex &&
    existing &&
    existing.contentHash === contentHash &&
    existing.isApproved &&
    existing.isActive &&
    existing.chunkCount > 0
  ) {
    return {
      slug: params.slug,
      status: 'skipped_unchanged',
      chunkCount: existing.chunkCount,
      version: existing.version,
      contentHash,
    };
  }

  const chunks = chunkKnowledgeDocument({
    title: params.title,
    sourcePath: params.sourcePath,
    rawText: normalized,
    chunkSize: cfg.chunkSize,
    chunkOverlap: cfg.chunkOverlap,
  });

  const embeddings = await generateEmbeddings(
    chunks.map((c) => `${params.title}\n${c.sectionHeading}\n${c.content}`),
    'retrieval.passage'
  );

  const hasPgVector = params.pgvectorAvailable ?? (await detectPgVectorExtension());

  await prisma.$transaction(
    async (tx) => {
      const doc = await tx.knowledgeDocument.upsert({
        where: { slug: params.slug },
        create: {
          slug: params.slug,
          title: params.title,
          category: params.category,
          language: params.language,
          version: params.version,
          sourcePath: params.sourcePath,
          contentHash,
          isApproved: true,
          isActive: true,
          chunkCount: chunks.length,
          indexedById: params.indexedById ?? null,
          indexedAt: new Date(),
        },
        update: {
          title: params.title,
          category: params.category,
          language: params.language,
          version: params.version,
          sourcePath: params.sourcePath,
          contentHash,
          isApproved: true,
          isActive: true,
          chunkCount: chunks.length,
          indexedById: params.indexedById ?? null,
          indexedAt: new Date(),
        },
      });

      await tx.knowledgeChunk.deleteMany({ where: { documentId: doc.id } });

      if (chunks.length > 0) {
        const CREATE_CHUNK_BATCH_SIZE = 15;
        for (let offset = 0; offset < chunks.length; offset += CREATE_CHUNK_BATCH_SIZE) {
          const slice = chunks.slice(offset, offset + CREATE_CHUNK_BATCH_SIZE);
          await tx.knowledgeChunk.createMany({
            data: slice.map((chunk, sliceIndex) => {
              const i = offset + sliceIndex;
              return {
                documentId: doc.id,
                chunkIndex: chunk.chunkIndex,
                title: chunk.title,
                sectionHeading: chunk.sectionHeading,
                category: params.category,
                language: params.language,
                version: params.version,
                sourceReference: `${params.slug}#${chunk.sectionHeading || chunk.chunkIndex}`,
                content: chunk.content,
                tokenCount: chunk.tokenCount,
                embedding: embeddings[i] || [],
                metadata: {
                  allowedRoles: params.allowedRoles ? [...params.allowedRoles] : [],
                },
              };
            }),
          });
        }

        if (hasPgVector) {
          const createdRows = await tx.knowledgeChunk.findMany({
            where: { documentId: doc.id },
            orderBy: { chunkIndex: 'asc' },
            select: { id: true, chunkIndex: true },
          });
          const ids: string[] = [];
          const vecLiterals: string[] = [];
          for (let i = 0; i < createdRows.length; i++) {
            const row = createdRows[i]!;
            const vec = embeddings[i];
            if (!vec || vec.length !== 384) continue;
            ids.push(row.id);
            vecLiterals.push(formatPgVectorLiteral(vec));
          }
          const EMBED_UPDATE_BATCH_SIZE = 5;
          for (let offset = 0; offset < ids.length; offset += EMBED_UPDATE_BATCH_SIZE) {
            const batchIds = ids.slice(offset, offset + EMBED_UPDATE_BATCH_SIZE);
            const batchVecs = vecLiterals.slice(offset, offset + EMBED_UPDATE_BATCH_SIZE);
            await tx.$executeRaw`
              UPDATE "knowledge_chunks" AS kc
              SET "embedding_vector" = v.vec::vector
              FROM (
                SELECT unnest(${batchIds}::text[]) AS id,
                       unnest(${batchVecs}::text[]) AS vec
              ) AS v
              WHERE kc."id" = v.id
            `;
          }
        }
      }
    },
    { timeout: 600_000, maxWait: 30_000 }
  );

  await bumpKnowledgeCacheEpoch();

  return {
    slug: params.slug,
    status: 'indexed',
    chunkCount: chunks.length,
    version: params.version,
    contentHash,
  };
}

/**
 * Full repository knowledge synchronization pipeline:
 * - Loads curated docs/{user-guides,buyer,farmer,delivery,admin,policies,faqs}/*.md
 * - Validates and excludes unapproved/technical files
 * - Skips unchanged content + model versions via fingerprint hash
 * - Removes retired, deleted, or rejected DB documents no longer in the approved catalog
 */
export async function ingestApprovedKnowledgeBase(options: {
  indexedById?: string | undefined;
  forceReindex?: boolean | undefined;
  repoRoot?: string | undefined;
} = {}): Promise<IngestionSummary> {
  const root = options.repoRoot || resolveRepoRoot();
  await warmUpDatabaseConnection();
  const pgvectorEnabled = await detectPgVectorExtension();
  const results: IngestionDocumentResult[] = [];
  const activeSlugs: string[] = [];

  for (const src of APPROVED_KNOWLEDGE_SOURCES) {
    const loaded = await loadApprovedMarkdownDocument(src, root);
    if (!loaded) {
      results.push({
        slug: src.slug,
        status: 'missing_file',
        chunkCount: 0,
        version: src.version,
      });
      continue;
    }

    const docResult = await ingestSingleApprovedDocument({
      slug: src.slug,
      title: src.title,
      category: src.category,
      language: src.language,
      version: src.version,
      sourcePath: src.relativePath,
      rawContent: loaded.rawContent,
      allowedRoles: src.allowedRoles,
      indexedById: options.indexedById,
      forceReindex: options.forceReindex,
      pgvectorAvailable: pgvectorEnabled,
    });
    if (docResult.status !== 'rejected') {
      activeSlugs.push(src.slug);
    }
    results.push(docResult);
  }

  const removedStaleCount = await removeRetiredOrUnapprovedDocs(activeSlugs);

  if (removedStaleCount > 0 || results.some((r) => r.status === 'indexed' || r.status === 'rejected')) {
    await bumpKnowledgeCacheEpoch();
  }

  return {
    totalSources: APPROVED_KNOWLEDGE_SOURCES.length,
    indexedCount: results.filter((r) => r.status === 'indexed').length,
    skippedCount: results.filter((r) => r.status === 'skipped_unchanged').length,
    removedStaleCount,
    rejectedCount: results.filter((r) => r.status === 'rejected').length,
    pgvectorEnabled,
    results,
  };
}
