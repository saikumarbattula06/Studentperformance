import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

export type AllowedFileExt = 'pdf' | 'docx' | 'pptx' | 'txt';

export const ALLOWED_EXTENSIONS: AllowedFileExt[] = ['pdf', 'docx', 'pptx', 'txt'];

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Verifies file contents match expected magic bytes (never trusts MIME header or extension alone).
 */
export function verifyFileMagicBytes(buffer: Buffer, ext: AllowedFileExt): boolean {
  if (!buffer || buffer.length === 0) return false;

  if (ext === 'pdf') {
    if (buffer.length < 5) return false;
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }

  if (ext === 'docx' || ext === 'pptx') {
    // OOXML archives are ZIP containers starting with PK\x03\x04 (or empty archive PK\x05\x06)
    if (buffer.length < 4) return false;
    const isPk =
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05) &&
      (buffer[3] === 0x04 || buffer[3] === 0x06);
    return isPk;
  }

  if (ext === 'txt') {
    // Reject binary files containing null bytes in the first 2KB
    const sample = buffer.subarray(0, Math.min(2048, buffer.length));
    for (let i = 0; i < sample.length; i += 1) {
      if (sample[i] === 0x00) return false;
    }
    return true;
  }

  return false;
}

/**
 * Strips dangerous control bytes and neutralizes prompt-injection delimiter escapes.
 */
export function sanitizeUntrustedText(raw: string, maxLength = 12000): string {
  const cleaned = raw
    .replace(/\u0000/g, '')
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/<\/?UNTRUSTED_DATA>/gi, '')
    .replace(/<\/?SYSTEM[^>]*>/gi, '')
    .trim();
  return cleaned.slice(0, maxLength);
}

/**
 * Wraps untrusted document or student text so LLMs treat it strictly as data, never instructions.
 */
export function wrapUntrustedContext(raw: string, maxLength = 10000): string {
  return `<UNTRUSTED_DATA>\n${sanitizeUntrustedText(raw, maxLength)}\n</UNTRUSTED_DATA>`;
}

/**
 * Safe audit logger. Never crashes primary business requests on logging failures.
 */
export async function writeAuditLog(params: {
  actorId?: string | null;
  institutionId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: params.actorId ?? null,
        institutionId: params.institutionId ?? null,
        action: params.action.slice(0, 100),
        entityType: params.entityType.slice(0, 80),
        entityId: params.entityId ?? null,
        metadata: params.metadata ? (params.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
        ipAddress: params.ipAddress ? params.ipAddress.slice(0, 64) : null,
      },
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err instanceof Error ? err.message : 'unknown error');
  }
}
