import crypto from 'crypto';

export interface DocumentChunk {
  chunkIndex: number;
  title: string;
  sectionHeading: string;
  sourceReference: string;
  content: string;
  tokenCount: number;
}

export function normalizeDocumentText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function computeContentHash(normalizedText: string, metadataSeed = ''): string {
  return crypto
    .createHash('sha256')
    .update(`${metadataSeed}\n${normalizedText}`)
    .digest('hex');
}

export function estimateTokenCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words * 1.3));
}

interface MarkdownSection {
  heading: string;
  body: string;
}

/**
 * Splits markdown content along semantic heading boundaries while preserving hierarchy.
 */
function splitByHeadings(text: string, documentTitle: string): MarkdownSection[] {
  const lines = text.split('\n');
  const sections: MarkdownSection[] = [];
  let currentHeading = documentTitle;
  let buffer: string[] = [];

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,4})\s+(.+?)\s*$/);
    if (headingMatch && headingMatch[2]) {
      const body = buffer.join('\n').trim();
      if (body.length > 0) {
        sections.push({ heading: currentHeading, body });
      }
      currentHeading = headingMatch[2].replace(/[*`]/g, '').trim();
      buffer = [line];
    } else {
      buffer.push(line);
    }
  }

  const tail = buffer.join('\n').trim();
  if (tail.length > 0) {
    sections.push({ heading: currentHeading, body: tail });
  }

  return sections.length > 0 ? sections : [{ heading: documentTitle, body: text }];
}

function splitOversizedSection(
  sectionText: string,
  maxChars: number,
  overlapChars: number
): string[] {
  if (sectionText.length <= maxChars) return [sectionText];

  const paragraphs = sectionText.split(/\n{2,}/);
  const parts: string[] = [];
  let current = '';

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed) parts.push(trimmed);
  };

  for (const para of paragraphs) {
    const cleanPara = para.trim();
    if (!cleanPara) continue;

    if ((current ? `${current}\n\n${cleanPara}` : cleanPara).length <= maxChars) {
      current = current ? `${current}\n\n${cleanPara}` : cleanPara;
      continue;
    }

    if (current) {
      flush();
      const tail = overlapChars > 0 ? current.slice(-overlapChars).trim() : '';
      current = tail ? `${tail}\n\n${cleanPara}` : cleanPara;
      if (current.length <= maxChars) continue;
    }

    // Hard wrap very large paragraphs by sentence/word boundaries
    let cursor = 0;
    const step = Math.max(120, maxChars - overlapChars);
    while (cursor < cleanPara.length) {
      let end = Math.min(cleanPara.length, cursor + maxChars);
      if (end < cleanPara.length) {
        const lastSpace = cleanPara.lastIndexOf(' ', end);
        if (lastSpace > cursor + Math.floor(maxChars * 0.6)) {
          end = lastSpace;
        }
      }
      const slice = cleanPara.slice(cursor, end).trim();
      if (slice) parts.push(slice);
      if (end >= cleanPara.length) break;
      cursor += step;
    }
    current = '';
  }

  if (current.trim()) flush();
  return parts;
}

/**
 * Chunks an approved knowledge document into normalized semantic passages with metadata.
 */
export function chunkKnowledgeDocument(params: {
  title: string;
  sourcePath: string;
  rawText: string;
  chunkSize?: number;
  chunkOverlap?: number;
}): DocumentChunk[] {
  const chunkSize = Math.max(250, params.chunkSize ?? 900);
  const chunkOverlap = Math.min(Math.floor(chunkSize * 0.4), Math.max(0, params.chunkOverlap ?? 150));
  const normalized = normalizeDocumentText(params.rawText);
  if (!normalized) return [];

  const sections = splitByHeadings(normalized, params.title);
  const chunks: DocumentChunk[] = [];
  let idx = 0;

  for (const section of sections) {
    const subParts = splitOversizedSection(section.body, chunkSize, chunkOverlap);
    for (const part of subParts) {
      chunks.push({
        chunkIndex: idx,
        title: params.title,
        sectionHeading: section.heading,
        sourceReference: `${params.sourcePath}#${section.heading}`,
        content: part,
        tokenCount: estimateTokenCount(part),
      });
      idx += 1;
    }
  }

  return chunks;
}
