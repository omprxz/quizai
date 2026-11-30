import { extractText, getDocumentProxy } from 'unpdf';
import { AppError } from '../errors.js';

export const MAX_AI_FILES = 3;
export const MAX_AI_FILE_BYTES = 4 * 1024 * 1024; // 4 MB per file
export const MAX_AI_TOTAL_BYTES = 8 * 1024 * 1024; // 8 MB total

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
]);

export function sanitizeFilename(name) {
  return String(name || 'attachment')
    .replace(/[/\\]/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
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
    const mimeType = String(file.type || '').toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      throw new AppError(
        `Unsupported file type "${mimeType || 'unknown'}". Allowed: PNG, JPEG, WEBP, GIF, PDF, TXT, MD, CSV.`,
        { status: 400, code: 'UNSUPPORTED_FILE_TYPE' }
      );
    }

    if (file.size > MAX_AI_FILE_BYTES) {
      throw new AppError(
        `File "${sanitizeFilename(file.name)}" exceeds the ${MAX_AI_FILE_BYTES / (1024 * 1024)} MB limit.`,
        { status: 400, code: 'FILE_TOO_LARGE' }
      );
    }

    totalBytes += file.size;
    if (totalBytes > MAX_AI_TOTAL_BYTES) {
      throw new AppError(
        `Total upload size exceeds ${MAX_AI_TOTAL_BYTES / (1024 * 1024)} MB.`,
        { status: 400, code: 'TOTAL_UPLOAD_TOO_LARGE' }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const base64 = buffer.toString('base64');
    const isImage = mimeType.startsWith('image/');
    const isPdf = mimeType === 'application/pdf';
    const isText = mimeType.startsWith('text/');

    let extractedText = '';
    if (isText) {
      extractedText = buffer.toString('utf8').slice(0, 50000);
    } else if (isPdf) {
      extractedText = await extractPdfTextSafe(buffer);
    }

    prepared.push({
      name: sanitizeFilename(file.name),
      mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
      size: file.size,
      base64,
      isImage,
      isPdf,
      isText,
      extractedText,
    });
  }

  return prepared;
}

export async function extractPdfTextSafe(buffer) {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    return String(text || '').trim().slice(0, 60000);
  } catch {
    return '';
  }
}
