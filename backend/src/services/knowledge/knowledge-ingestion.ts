import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import prisma from '../../config/prisma.js';
import { getAiConfig } from '../../config/ai.js';
import { cacheService } from '../../config/redis.js';
import { chunkKnowledgeDocument, computeContentHash, normalizeDocumentText } from './document-chunking.js';
import { formatPgVectorLiteral, generateEmbeddings } from './embedding-provider.js';

export interface ApprovedKnowledgeSource {
  slug: string;
  title: string;
  category: 'DOCUMENTATION' | 'FAQ' | 'POLICY' | 'GUIDE' | 'ADR';
  language: 'en' | 'am' | 'om';
  version: string;
  relativePath: string;
}

export interface IngestionDocumentResult {
  slug: string;
  status: 'indexed' | 'skipped_unchanged' | 'missing_file';
  chunkCount: number;
  version: string;
  contentHash?: string;
}

export interface IngestionSummary {
  totalSources: number;
  indexedCount: number;
  skippedCount: number;
  removedStaleCount: number;
  pgvectorEnabled: boolean;
  results: IngestionDocumentResult[];
}

export const KNOWLEDGE_CACHE_EPOCH_KEY = 'ai:knowledge:epoch';

/**
 * Curated, approved platform documentation manifest.
 * Only files listed here (or explicitly submitted as approved docs by ADMIN/SUPERADMIN)
 * are indexed into PostgreSQL and accessible to the RAG retriever.
 */
export const APPROVED_KNOWLEDGE_SOURCES: readonly ApprovedKnowledgeSource[] = [
  {
    slug: 'platform-policy-faq-en',
    title: 'AgriMarket Platform Policies, Business Rules & FAQ (English)',
    category: 'FAQ',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/PLATFORM_POLICY_AND_FAQ_EN.md',
  },
  {
    slug: 'platform-policy-faq-am',
    title: 'AgriMarket Platform Policies & FAQ (Amharic)',
    category: 'FAQ',
    language: 'am',
    version: '1.0.0',
    relativePath: 'docs/PLATFORM_POLICY_AND_FAQ_AM.md',
  },
  {
    slug: 'platform-policy-faq-om',
    title: 'AgriMarket Platform Policies & FAQ (Afaan Oromo)',
    category: 'FAQ',
    language: 'om',
    version: '1.0.0',
    relativePath: 'docs/PLATFORM_POLICY_AND_FAQ_OM.md',
  },
  {
    slug: 'customer-flow-guide',
    title: 'AgriMarket Customer & Buyer Flows Reference',
    category: 'GUIDE',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/customer_flow.md',
  },
  {
    slug: 'delivery-worker-operations-manual',
    title: 'Delivery Worker & Inter-City Logistics Operations Manual',
    category: 'GUIDE',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/DELIVERY_WORKER_OPERATIONS_MANUAL.md',
  },
  {
    slug: 'geolocation-tracking-guide',
    title: 'Geolocation, PostGIS Proximity & Real-Time Delivery Tracking',
    category: 'DOCUMENTATION',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/GEOLOCATION_AND_TRACKING.md',
  },
  {
    slug: 'platform-srs',
    title: 'AgriMarket Software Requirements Specification (SRS)',
    category: 'POLICY',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/AgriMarket_Software_Requirements_Specification_SRS.md',
  },
  {
    slug: 'platform-sdd',
    title: 'AgriMarket Software Design Description (SDD)',
    category: 'DOCUMENTATION',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/AgriMarket_Software_Design_Description_SDD.md',
  },
  {
    slug: 'adr-auth-session',
    title: 'ADR 0002: JWT Authentication & Session Security',
    category: 'ADR',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/adr/0002-dual-mode-stateful-stateless-jwt-authentication.md',
  },
  {
    slug: 'adr-cart-dispatch',
    title: 'ADR 0004: Multi-Farmer Cart Partitioning & Discrete Dispatch',
    category: 'ADR',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/adr/0004-multi-farmer-cart-partitioning-and-discrete-dispatch.md',
  },
  {
    slug: 'adr-geolocation-privacy',
    title: 'ADR 0005: Consent-Based Differential Geolocation Privacy',
    category: 'ADR',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/adr/0005-consent-based-differential-geolocation-privacy.md',
  },
  {
    slug: 'adr-chapa-payments',
    title: 'ADR 0007: Payment Gateway Architecture (Chapa)',
    category: 'ADR',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/adr/0007-payment-gateway-abstraction-chapa-and-sandbox-emulation.md',
  },
  {
    slug: 'adr-rbac-verification',
    title: 'ADR 0008: Role-Based Access Control & Verification',
    category: 'ADR',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/adr/0008-rbac-with-administrative-onboarding-verification.md',
  },
  {
    slug: 'adr-messaging-moderation',
    title: 'ADR 0009: In-Platform Messaging & Administrative Moderation',
    category: 'ADR',
    language: 'en',
    version: '1.0.0',
    relativePath: 'docs/adr/0009-in-platform-messaging-with-administrative-moderation.md',
  },
] as const;

export function resolveRepoRoot(): string {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  // backend/src/services/knowledge -> repo root (4 levels up)
  return path.resolve(__dirname, '../../../../');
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

export async function bumpKnowledgeCacheEpoch(): Promise<void> {
  await cacheService.set(KNOWLEDGE_CACHE_EPOCH_KEY, String(Date.now()), 86_400 * 7);
}

/**
 * Ingests a single approved document cleanly inside a database transaction:
 * - Skips unchanged content via SHA-256 contentHash
 * - Replaces chunks transactionally when modified
 * - Updates pgvector column when extension is active
 */
export async function ingestSingleApprovedDocument(params: {
  slug: string;
  title: string;
  category: string;
  language: 'en' | 'am' | 'om';
  version: string;
  sourcePath: string;
  rawContent: string;
  indexedById?: string | undefined;
  forceReindex?: boolean | undefined;
  pgvectorAvailable?: boolean | undefined;
}): Promise<IngestionDocumentResult> {
  const cfg = getAiConfig();
  const normalized = normalizeDocumentText(params.rawContent);
  const contentHash = computeContentHash(
    normalized,
    JSON.stringify({
      title: params.title,
      category: params.category,
      language: params.language,
      version: params.version,
      sourcePath: params.sourcePath,
      embeddingProvider: cfg.embeddingProvider,
      embeddingModel: cfg.embeddingProvider === 'local_hybrid' ? 'local_hybrid_384' : cfg.embeddingModel,
      chunkSize: cfg.chunkSize,
      chunkOverlap: cfg.chunkOverlap,
    })
  );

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
                sourceReference: chunk.sourceReference,
                content: chunk.content,
                tokenCount: chunk.tokenCount,
                embedding: embeddings[i] || [],
                metadata: { sourcePath: params.sourcePath },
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
 * - Indexes approved docs/*.md & docs/adr/*.md entries
 * - Skips unchanged files via contentHash
 * - Removes stale DB documents no longer in the approved catalog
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
    const absPath = path.resolve(root, src.relativePath);
    let rawContent: string | null = null;
    try {
      rawContent = await fs.readFile(absPath, 'utf8');
    } catch {
      results.push({
        slug: src.slug,
        status: 'missing_file',
        chunkCount: 0,
        version: src.version,
      });
      continue;
    }

    activeSlugs.push(src.slug);
    const docResult = await ingestSingleApprovedDocument({
      slug: src.slug,
      title: src.title,
      category: src.category,
      language: src.language,
      version: src.version,
      sourcePath: src.relativePath,
      rawContent,
      indexedById: options.indexedById,
      forceReindex: options.forceReindex,
      pgvectorAvailable: pgvectorEnabled,
    });
    results.push(docResult);
  }

  // Remove stale approved manifest entries that were removed or retired from APPROVED_KNOWLEDGE_SOURCES
  let removedStaleCount = 0;
  if (activeSlugs.length > 0) {
    const deleted = await prisma.knowledgeDocument.deleteMany({
      where: {
        sourcePath: { startsWith: 'docs/' },
        slug: { notIn: activeSlugs },
      },
    });
    removedStaleCount = deleted.count;
  }

  if (removedStaleCount > 0 || results.some((r) => r.status === 'indexed')) {
    await bumpKnowledgeCacheEpoch();
  }

  return {
    totalSources: APPROVED_KNOWLEDGE_SOURCES.length,
    indexedCount: results.filter((r) => r.status === 'indexed').length,
    skippedCount: results.filter((r) => r.status === 'skipped_unchanged').length,
    removedStaleCount,
    pgvectorEnabled,
    results,
  };
}
