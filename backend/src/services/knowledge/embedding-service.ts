import http from 'node:http';
import https from 'node:https';
import { getAiConfig } from '../../config/ai.js';

/**
 * Computes L2-normalized unit vector.
 */
export function normalizeVector(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    normSq += (vec[i] ?? 0) * (vec[i] ?? 0);
  }
  const norm = Math.sqrt(normSq);
  if (!Number.isFinite(norm) || norm <= 1e-12) {
    return vec.map(() => 0);
  }
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    magA += av * av;
    magB += bv * bv;
  }
  if (magA <= 1e-12 || magB <= 1e-12) return 0;
  return Math.max(-1, Math.min(1, dot / (Math.sqrt(magA) * Math.sqrt(magB))));
}

export function formatPgVectorLiteral(vec: readonly number[]): string {
  return `[${vec.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0)).join(',')}]`;
}

function fnv1a32(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic multilingual feature-hashing embedding over Latin + Ethiopic/Ge'ez text.
 * Produces L2-normalized fixed-dimension vectors compatible with PostgreSQL pgvector(384).
 */
export function computeLocalHybridEmbedding(text: string, dimensions = 384): number[] {
  const vec = new Array<number>(dimensions).fill(0);
  const cleaned = text
    .normalize('NFKC')
    // Separate Ethiopic script from attached Latin/ASCII words (e.g., "በChapa" -> "በ Chapa")
    .replace(/([\u1200-\u137F])([A-Za-z0-9])/g, '$1 $2')
    .replace(/([A-Za-z0-9])([\u1200-\u137F])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return vec;

  const isEthiopic = (s: string) => /[\u1200-\u137F]/.test(s);
  const tokens = cleaned.split(' ').filter((t) => t.length >= 2 || isEthiopic(t));

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    // Unigram token hash
    const h1 = fnv1a32(`u:${tok}`);
    const idx1 = h1 % dimensions;
    const sign1 = (fnv1a32(`su:${tok}`, 97) & 1) === 0 ? 1 : -1;
    vec[idx1] = (vec[idx1] ?? 0) + sign1 * 2.0;

    // Bigram phrase hash
    if (i + 1 < tokens.length) {
      const bigram = `${tok}_${tokens[i + 1]!}`;
      const h2 = fnv1a32(`b:${bigram}`);
      const idx2 = h2 % dimensions;
      const sign2 = (fnv1a32(`sb:${bigram}`, 131) & 1) === 0 ? 1 : -1;
      vec[idx2] = (vec[idx2] ?? 0) + sign2 * 1.4;
    }

    const chars = Array.from(tok);
    // For Ethiopic fidäl syllables (abugida), 2-grams capture noun/verb stems even with prefixes (የ-, በ-, ለ-)
    if (isEthiopic(tok) && chars.length >= 2) {
      for (let c = 0; c <= chars.length - 2; c++) {
        const bi = chars.slice(c, c + 2).join('');
        const h2c = fnv1a32(`eb:${bi}`);
        const idx2c = h2c % dimensions;
        const sign2c = (fnv1a32(`seb:${bi}`, 211) & 1) === 0 ? 1 : -1;
        vec[idx2c] = (vec[idx2c] ?? 0) + sign2c * 1.1;
      }
    }

    // Character 3-grams
    for (let c = 0; c <= chars.length - 3; c++) {
      const tri = chars.slice(c, c + 3).join('');
      const h3 = fnv1a32(`c:${tri}`);
      const idx3 = h3 % dimensions;
      const sign3 = (fnv1a32(`sc:${tri}`, 193) & 1) === 0 ? 1 : -1;
      vec[idx3] = (vec[idx3] ?? 0) + sign3 * 0.65;
    }
  }

  return normalizeVector(vec);
}

export type EmbeddingTask = 'retrieval.passage' | 'retrieval.query';

let externalTestEmbedder: ((texts: string[], task: EmbeddingTask) => Promise<number[][]>) | null = null;

export function __setExternalEmbedderForTesting(
  fn: ((texts: string[], task: EmbeddingTask) => Promise<number[][]>) | null
): void {
  externalTestEmbedder = fn;
}

const EMBEDDING_BATCH_SIZE = 16;

interface JsonHttpResponse {
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  json: () => Promise<unknown>;
}

/**
 * Fallback IPv4-pinned HTTPS/HTTP POST client used when Node's undici fetch hits
 * connect/DNS stalls (>10s) on high-latency or IPv6-less networks.
 */
function postJsonOverIpv4(
  endpointUrl: string,
  headers: Record<string, string>,
  payload: string,
  timeoutMs = 25_000
): Promise<JsonHttpResponse> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(endpointUrl);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;

    const req = transport.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        family: 4,
        timeout: timeoutMs,
        headers: {
          ...headers,
          'Content-Length': Buffer.byteLength(payload).toString(),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode ?? 0;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            text: async () => raw,
            json: async () => JSON.parse(raw) as unknown,
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`IPv4 request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function fetchRemoteEmbeddingBatch(
  texts: string[],
  task: EmbeddingTask
): Promise<number[][] | null> {
  const cfg = getAiConfig();
  if (!cfg.embeddingApiKey || (cfg.embeddingProvider !== 'jina' && cfg.embeddingProvider !== 'openai_compatible')) {
    return null;
  }

  const requestBody: Record<string, unknown> =
    cfg.embeddingProvider === 'jina'
      ? {
          model: cfg.embeddingModel,
          task,
          dimensions: cfg.embeddingDimensions,
          normalized: true,
          input: texts,
        }
      : {
          model: cfg.embeddingModel,
          input: texts,
          dimensions: cfg.embeddingDimensions,
        };

  const payload = JSON.stringify(requestBody);
  const headers = {
    Authorization: `Bearer ${cfg.embeddingApiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  let preferIpv4Socket = false;
  const maxAttempts = 3;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res: JsonHttpResponse = preferIpv4Socket
        ? await postJsonOverIpv4(cfg.embeddingEndpointUrl, headers, payload, 25_000)
        : await fetch(cfg.embeddingEndpointUrl, {
            method: 'POST',
            headers,
            body: payload,
            signal: AbortSignal.timeout(25_000),
          });

      if (!res.ok) {
        if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts - 1) {
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          continue;
        }
        const errPreview = await res.text().catch(() => '');
        console.warn(
          `[EmbeddingProvider:${cfg.embeddingProvider}] HTTP ${res.status}: ${errPreview.slice(0, 180)}`
        );
        return null;
      }

      const json = (await res.json()) as { data?: Array<{ embedding?: number[]; index?: number }> };
      if (!Array.isArray(json.data) || json.data.length !== texts.length) {
        console.warn(
          `[EmbeddingProvider:${cfg.embeddingProvider}] Unexpected embedding payload count.`
        );
        return null;
      }

      const ordered = [...json.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      return ordered.map((d) => normalizeVector(d.embedding || []));
    } catch (err) {
      // If native fetch() hit an undici connect/DNS error, switch subsequent retries to IPv4 socket client.
      preferIpv4Socket = true;
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      console.warn(
        `[EmbeddingProvider:${cfg.embeddingProvider}] Request error, falling back to local hybrid:`,
        err instanceof Error ? err.message : String(err)
      );
      return null;
    }
  }
  return null;
}

/**
 * Generates normalized embedding vectors for one or more texts using the configured provider.
 */
export async function generateEmbeddings(
  texts: string[],
  task: EmbeddingTask = 'retrieval.passage'
): Promise<number[][]> {
  const cfg = getAiConfig();
  if (texts.length === 0) return [];

  if (externalTestEmbedder) {
    const out = await externalTestEmbedder(texts, task);
    return out.map(normalizeVector);
  }

  if (
    (cfg.embeddingProvider === 'jina' || cfg.embeddingProvider === 'openai_compatible') &&
    cfg.embeddingApiKey
  ) {
    const allVectors: number[][] = [];
    let remoteSucceeded = true;

    for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
      const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);
      const batchVecs = await fetchRemoteEmbeddingBatch(batch, task);
      if (!batchVecs) {
        remoteSucceeded = false;
        break;
      }
      allVectors.push(...batchVecs);
    }

    if (remoteSucceeded && allVectors.length === texts.length) {
      return allVectors;
    }
  }

  return texts.map((text) => computeLocalHybridEmbedding(text, cfg.embeddingDimensions));
}

export async function generateSingleEmbedding(
  text: string,
  task: EmbeddingTask = 'retrieval.query'
): Promise<number[]> {
  const [vec] = await generateEmbeddings([text], task);
  return vec || new Array<number>(getAiConfig().embeddingDimensions).fill(0);
}
