import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import type { AllowedFileExt } from './security';

const UPLOADS_ROOT = process.env.VERCEL
  ? path.join('/tmp', 'uploads')
  : path.resolve(process.cwd(), 'uploads');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now',
  'old', 'see', 'two', 'way', 'who', 'did', 'its', 'let', 'put', 'say', 'she', 'too',
  'use', 'that', 'with', 'have', 'this', 'will', 'your', 'from', 'they', 'know', 'want',
  'been', 'good', 'much', 'some', 'time', 'very', 'when', 'come', 'here', 'just', 'like',
  'long', 'make', 'many', 'over', 'such', 'take', 'than', 'them', 'well', 'were', 'what',
  'into', 'also', 'each', 'then', 'only', 'more', 'most', 'which', 'their', 'about', 'there',
]);

export async function saveUploadedFile(buffer: Buffer, ext: AllowedFileExt): Promise<{
  storageKey: string;
  storageProvider: string;
}> {
  await fs.mkdir(UPLOADS_ROOT, { recursive: true });
  const storageKey = `${crypto.randomUUID()}.${ext}`;
  const fullPath = path.join(UPLOADS_ROOT, path.basename(storageKey));
  await fs.writeFile(fullPath, buffer);
  return { storageKey, storageProvider: 'local' };
}

export async function readUploadedFile(storageKey: string): Promise<Buffer> {
  const safeName = path.basename(storageKey);
  const fullPath = path.join(UPLOADS_ROOT, safeName);
  return fs.readFile(fullPath);
}

export async function deleteUploadedFile(storageKey: string): Promise<void> {
  try {
    const safeName = path.basename(storageKey);
    await fs.unlink(path.join(UPLOADS_ROOT, safeName));
  } catch {
    // ignore missing file
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export async function extractDocumentText(
  buffer: Buffer,
  ext: AllowedFileExt
): Promise<{ text: string; pageCount: number }> {
  if (ext === 'txt') {
    const text = buffer.toString('utf-8').replace(/\u0000/g, '').trim();
    const approxPages = Math.max(1, Math.ceil(text.length / 2500));
    return { text, pageCount: approxPages };
  }

  if (ext === 'pdf') {
    const data = await pdfParse(buffer);
    return {
      text: (data.text || '').trim(),
      pageCount: data.numpages || 1,
    };
  }

  if (ext === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    const text = (result.value || '').trim();
    return {
      text,
      pageCount: Math.max(1, Math.ceil(text.length / 2500)),
    };
  }

  // ext === 'pptx': unzip and extract <a:t> runs from slide XML files in order
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((f) => /^ppt\/slides\/slide\d+\.xml$/i.test(f))
    .sort((a, b) => {
      const na = Number.parseInt(a.match(/\d+/)?.[0] ?? '0', 10);
      const nb = Number.parseInt(b.match(/\d+/)?.[0] ?? '0', 10);
      return na - nb;
    });

  const slideTexts: string[] = [];
  for (const fileName of slideFiles) {
    const xml = await zip.files[fileName].async('text');
    const runs = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) =>
      decodeXmlEntities(m[1]).trim()
    );
    const slideContent = runs.filter(Boolean).join(' ');
    if (slideContent) {
      slideTexts.push(`[Slide ${slideTexts.length + 1}]\n${slideContent}`);
    }
  }

  return {
    text: slideTexts.join('\n\n').trim(),
    pageCount: Math.max(1, slideFiles.length),
  };
}

export function extractKeywords(text: string, limit = 12): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  const counts = new Map<string, number>();
  for (const t of tokens) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word]) => word);
}

/**
 * Computes a sparse normalized TF vector (for zero-dependency hybrid RAG cosine scoring).
 */
export function buildTermVector(text: string): Record<string, number> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  if (tokens.length === 0) return {};
  const counts: Record<string, number> = {};
  for (const t of tokens) {
    counts[t] = (counts[t] ?? 0) + 1;
  }
  let normSq = 0;
  for (const k of Object.keys(counts)) {
    counts[k] = 1 + Math.log(counts[k]);
    normSq += counts[k] * counts[k];
  }
  const norm = Math.sqrt(normSq) || 1;
  const vec: Record<string, number> = {};
  const sorted = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 64);
  for (const [k, v] of sorted) {
    vec[k] = Math.round((v / norm) * 10000) / 10000;
  }
  return vec;
}

export function cosineTermSimilarity(a: Record<string, number>, b: Record<string, number>): number {
  let dot = 0;
  for (const key of Object.keys(a)) {
    if (b[key] !== undefined) {
      dot += a[key] * b[key];
    }
  }
  return Math.round(dot * 10000) / 10000;
}

export interface ChunkSpec {
  chunkIndex: number;
  pageNumber: number;
  content: string;
  tokenCount: number;
  keywords: string[];
  embedding: Record<string, number>;
}

export function chunkDocumentText(
  text: string,
  pageCount: number,
  chunkSizeChars = 900,
  overlapChars = 150
): ChunkSpec[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const chunks: ChunkSpec[] = [];
  let cursor = 0;
  let chunkIndex = 0;

  while (cursor < clean.length && chunks.length < 200) {
    let end = Math.min(clean.length, cursor + chunkSizeChars);
    if (end < clean.length) {
      const lastBreak = Math.max(
        clean.lastIndexOf('\n\n', end),
        clean.lastIndexOf('. ', end),
        clean.lastIndexOf(' ', end)
      );
      if (lastBreak > cursor + Math.floor(chunkSizeChars * 0.5)) {
        end = lastBreak + 1;
      }
    }

    const content = clean.slice(cursor, end).trim();
    if (content.length >= 20 || chunks.length === 0) {
      const progress = cursor / Math.max(1, clean.length);
      const slideMatch = content.match(/\[Slide (\d+)\]/);
      const pageNumber = slideMatch
        ? Number.parseInt(slideMatch[1], 10)
        : Math.min(pageCount, Math.max(1, Math.floor(progress * pageCount) + 1));

      chunks.push({
        chunkIndex,
        pageNumber,
        content,
        tokenCount: Math.ceil(content.split(/\s+/).length * 1.3),
        keywords: extractKeywords(content, 8),
        embedding: buildTermVector(content),
      });
      chunkIndex += 1;
    }

    if (end >= clean.length) break;
    cursor = Math.max(cursor + 1, end - overlapChars);
  }

  return chunks;
}

export function buildDocumentIntelligenceFallback(text: string, filename: string): {
  summary: string;
  identifiedTopics: string[];
  keyConcepts: string[];
} {
  const sentences = text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);
  const summary =
    sentences.slice(0, 3).join(' ') ||
    `Uploaded document "${filename}" processed (${text.length} characters extracted).`;
  const keywords = extractKeywords(text, 10);
  const identifiedTopics = keywords.slice(0, 4).map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return {
    summary: summary.slice(0, 1200),
    identifiedTopics,
    keyConcepts: keywords,
  };
}
