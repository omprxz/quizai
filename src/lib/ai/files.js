import { extractText, getDocumentProxy } from 'unpdf';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { AppError } from '../errors.js';

export const MAX_AI_FILES = 6;
export const MAX_AI_FILE_BYTES = 12 * 1024 * 1024; // 12 MB per file
export const MAX_AI_TOTAL_BYTES = 20 * 1024 * 1024; // 20 MB total

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
]);

const EXT_TO_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogv: 'video/ogg',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
};

export function sanitizeFilename(name) {
  return String(name || 'attachment')
    .replace(/[/\\]/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
}

export function resolveMimeType(rawMime, filename = '') {
  const cleanMime = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (cleanMime && ALLOWED_MIME_TYPES.has(cleanMime)) {
    if (cleanMime === 'image/jpg') return 'image/jpeg';
    if (cleanMime === 'application/csv') return 'text/csv';
    return cleanMime;
  }
  const ext = String(filename).split('.').pop()?.toLowerCase() || '';
  if (ext && EXT_TO_MIME[ext]) {
    return EXT_TO_MIME[ext];
  }
  return cleanMime;
}

async function extractPdfTextSafe(buffer) {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    return String(text || '').trim().slice(0, 50000);
  } catch {
    return '';
  }
}

async function extractDocumentText(buffer, mimeType) {
  if (mimeType === 'application/pdf') {
    return extractPdfTextSafe(buffer);
  }
  if (
    mimeType === 'text/plain' ||
    mimeType === 'text/markdown' ||
    mimeType === 'text/csv'
  ) {
    return buffer.toString('utf8').slice(0, 50000);
  }
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const result = await mammoth.extractRawText({ buffer });
    return String(result?.value || '').trim().slice(0, 50000);
  }
  if (mimeType === 'application/msword') {
    // Legacy binary .doc fallback: extract printable ASCII/UTF-8 runs
    const raw = buffer.toString('latin1').replace(/[^\x20-\x7E\r\n\t]+/g, ' ');
    return raw.replace(/\s{3,}/g, ' ').trim().slice(0, 50000);
  }
  if (
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mimeType === 'application/vnd.ms-excel'
  ) {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const parts = [];
    for (const sheetName of wb.SheetNames.slice(0, 8)) {
      const sheet = wb.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet);
      if (csv && csv.trim()) {
        parts.push(`[Sheet: ${sheetName}]\n${csv.trim()}`);
      }
    }
    return parts.join('\n\n').slice(0, 50000);
  }
  return '';
}

export async function normalizeBufferAttachment({ buffer, name, mimeType: rawMime }) {
  const safeName = sanitizeFilename(name);
  const mimeType = resolveMimeType(rawMime, safeName);

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new AppError(
      `Unsupported file type "${mimeType || 'unknown'}" for "${safeName}". Supported: PNG, JPEG, WEBP, GIF, MP4, WEBM, MOV, PDF, DOC, DOCX, TXT, MD, CSV, XLS, XLSX.`,
      { status: 400, code: 'UNSUPPORTED_FILE_TYPE' }
    );
  }

  if (buffer.length > MAX_AI_FILE_BYTES) {
    throw new AppError(
      `File "${safeName}" exceeds the ${MAX_AI_FILE_BYTES / (1024 * 1024)} MB limit.`,
      { status: 400, code: 'FILE_TOO_LARGE' }
    );
  }

  const isImage = mimeType.startsWith('image/');
  const isVideo = mimeType.startsWith('video/');
  const isPdf = mimeType === 'application/pdf';
  const isText =
    mimeType.startsWith('text/') ||
    mimeType.includes('wordprocessingml') ||
    mimeType === 'application/msword' ||
    mimeType.includes('spreadsheetml') ||
    mimeType === 'application/vnd.ms-excel';

  const extractedText = isImage || isVideo ? '' : await extractDocumentText(buffer, mimeType);
  const base64 = isImage || isVideo || isPdf ? buffer.toString('base64') : '';

  return {
    name: safeName,
    mimeType,
    size: buffer.length,
    base64,
    isImage,
    isVideo,
    isPdf,
    isText,
    extractedText,
  };
}

/**
 * Validate uploaded File/Blob objects and normalize them into an internal
 * buffer + metadata structure so fallback hops never lose attachments.
 */
export async function prepareUploadedFiles(rawFiles = []) {
  const validList = Array.from(rawFiles || []).filter(
    (f) => f && typeof f.arrayBuffer === 'function' && f.size > 0
  );

  if (validList.length === 0) {
    return [];
  }

  if (validList.length > MAX_AI_FILES) {
    throw new AppError(`Maximum ${MAX_AI_FILES} files allowed per request.`, {
      status: 400,
      code: 'TOO_MANY_FILES',
    });
  }

  let totalBytes = 0;
  const prepared = [];

  for (const file of validList) {
    totalBytes += file.size;
    if (totalBytes > MAX_AI_TOTAL_BYTES) {
      throw new AppError(
        `Total upload size exceeds ${MAX_AI_TOTAL_BYTES / (1024 * 1024)} MB.`,
        { status: 400, code: 'TOTAL_UPLOAD_TOO_LARGE' }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const normalized = await normalizeBufferAttachment({
      buffer,
      name: file.name,
      mimeType: file.type,
    });
    prepared.push(normalized);
  }

  return prepared;
}
