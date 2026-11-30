import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';
import { YoutubeTranscript } from 'youtube-transcript';
import { AppError } from './errors.js';
import {
  MAX_AI_FILE_BYTES,
  MAX_AI_TOTAL_BYTES,
  normalizeBufferAttachment,
} from './ai/files.js';

const FETCH_TIMEOUT_MS = 15000;
const MAX_WEB_HTML_BYTES = 2 * 1024 * 1024; // 2 MB HTML limit
const MAX_TEXT_CHARS = 25000;

function isPrivateIpAddress(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (norm === '::1' || norm === '::') return true;
    if (norm.startsWith('fc') || norm.startsWith('fd')) return true;
    if (norm.startsWith('fe80:')) return true;
    if (norm.startsWith('::ffff:')) {
      return isPrivateIpAddress(norm.slice(7));
    }
    return false;
  }
  return true;
}

export async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new AppError('Invalid URL format.', { status: 400, code: 'INVALID_URL' });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('Only http:// and https:// URLs are allowed.', {
      status: 400,
      code: 'INVALID_URL_PROTOCOL',
    });
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new AppError('Private or local network URLs are not allowed.', {
      status: 400,
      code: 'SSRF_BLOCKED',
    });
  }

  if (net.isIP(hostname)) {
    if (isPrivateIpAddress(hostname)) {
      throw new AppError('Private IP URLs are not allowed.', {
        status: 400,
        code: 'SSRF_BLOCKED',
      });
    }
    return parsed;
  }

  let records = [];
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new AppError(`Unable to resolve host "${hostname}".`, {
      status: 400,
      code: 'URL_DNS_FAILED',
    });
  }

  if (!records.length || records.some((r) => isPrivateIpAddress(r.address))) {
    throw new AppError('Target host resolves to a restricted network address.', {
      status: 400,
      code: 'SSRF_BLOCKED',
    });
  }

  return parsed;
}

async function fetchBufferWithLimit(url, maxBytes) {
  await assertSafePublicUrl(url);
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'User-Agent': 'QuizAI-ContextFetcher/1.0 (+https://quizai.dailybuild.tech)',
      Accept: '*/*',
    },
  });

  if (!res.ok) {
    throw new AppError(`Failed to fetch URL (${res.status} ${res.statusText}).`, {
      status: 400,
      code: 'URL_FETCH_FAILED',
    });
  }

  // Verify final redirected URL is also public
  if (res.url && res.url !== url) {
    await assertSafePublicUrl(res.url);
  }

  const contentLength = Number(res.headers.get('content-length') || 0);
  if (contentLength > maxBytes) {
    throw new AppError(
      `Remote resource exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`,
      { status: 400, code: 'REMOTE_FILE_TOO_LARGE' }
    );
  }

  const reader = res.body?.getReader?.();
  if (!reader) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new AppError('Remote resource exceeds maximum allowed size.', {
        status: 400,
        code: 'REMOTE_FILE_TOO_LARGE',
      });
    }
    return {
      buffer: Buffer.from(ab),
      contentType: res.headers.get('content-type') || '',
      finalUrl: res.url || url,
    };
  }

  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
      throw new AppError(
        `Remote resource exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`,
        { status: 400, code: 'REMOTE_FILE_TOO_LARGE' }
      );
    }
    chunks.push(Buffer.from(value));
  }

  return {
    buffer: Buffer.concat(chunks),
    contentType: res.headers.get('content-type') || '',
    finalUrl: res.url || url,
  };
}

export function extractYouTubeVideoId(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let id = '';
  if (host === 'youtu.be') {
    id = parsed.pathname.split('/').filter(Boolean)[0] || '';
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    if (parsed.pathname === '/watch') {
      id = parsed.searchParams.get('v') || '';
    } else {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
        id = parts[1] || '';
      }
    }
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

async function fetchYouTubeTranscriptFallback(videoId, lang) {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const res = await fetch(watchUrl, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': lang && lang !== 'auto' ? `${lang},en;q=0.8` : 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) return null;
  const html = await res.text();
  const match = html.match(/"captionTracks":(\[[^\]]+\])/);
  if (!match) return null;

  let tracks = [];
  try {
    tracks = JSON.parse(match[1]);
  } catch {
    return null;
  }
  if (!Array.isArray(tracks) || tracks.length === 0) return null;

  const targetLang = lang && lang !== 'auto' ? lang.toLowerCase() : 'en';
  const chosen =
    tracks.find((t) => String(t.languageCode || '').toLowerCase() === targetLang) ||
    tracks.find((t) => String(t.languageCode || '').toLowerCase().startsWith(targetLang.split('-')[0])) ||
    tracks[0];

  if (!chosen?.baseUrl) return null;
  const capRes = await fetch(chosen.baseUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!capRes.ok) return null;
  const xml = await capRes.text();
  const $ = cheerio.load(xml, { xmlMode: true });
  const lines = [];
  $('text').each((_, el) => {
    const t = $(el).text().replace(/\s+/g, ' ').trim();
    if (t) lines.push(t);
  });
  return lines.length ? lines.join(' ') : null;
}

export async function fetchYouTubeTranscriptText(rawUrl, transcriptLanguage = 'en') {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) {
    throw new AppError(`Invalid YouTube URL: ${rawUrl}`, {
      status: 400,
      code: 'INVALID_YOUTUBE_URL',
    });
  }

  const lang = transcriptLanguage && transcriptLanguage !== 'auto' ? transcriptLanguage : undefined;
  let segments = [];
  try {
    segments = await YoutubeTranscript.fetchTranscript(videoId, lang ? { lang } : undefined);
  } catch {
    // Fallback below if language-specific or library call fails
  }

  if (Array.isArray(segments) && segments.length > 0) {
    const text = segments
      .map((s) => String(s.text || '').trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_TEXT_CHARS);
    if (text) return { videoId, text };
  }

  const fallbackText = await fetchYouTubeTranscriptFallback(videoId, transcriptLanguage);
  if (fallbackText) {
    return { videoId, text: fallbackText.slice(0, MAX_TEXT_CHARS) };
  }

  // Last try without language constraint if user selected a specific language that has no track
  if (lang) {
    try {
      const anySegs = await YoutubeTranscript.fetchTranscript(videoId);
      if (Array.isArray(anySegs) && anySegs.length > 0) {
        const text = anySegs
          .map((s) => String(s.text || '').trim())
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, MAX_TEXT_CHARS);
        if (text) return { videoId, text };
      }
    } catch {
      // ignore
    }
  }

  throw new AppError(
    `No public transcript/captions found for YouTube video (${videoId}). Try a video with captions enabled or paste the transcript as text.`,
    { status: 400, code: 'YOUTUBE_TRANSCRIPT_UNAVAILABLE' }
  );
}

export async function fetchWebsiteText(rawUrl) {
  const { buffer, contentType, finalUrl } = await fetchBufferWithLimit(rawUrl, MAX_WEB_HTML_BYTES);
  const mime = contentType.split(';')[0].trim().toLowerCase();

  if (mime && !mime.includes('html') && !mime.includes('text/') && !mime.includes('xml')) {
    throw new AppError(
      `URL "${rawUrl}" returned "${mime}" instead of a web page. Use the Media/File URL option for documents, PDFs, images, or videos.`,
      { status: 400, code: 'UNSUPPORTED_WEB_CONTENT' }
    );
  }

  const html = buffer.toString('utf8');
  const $ = cheerio.load(html);
  $('script, style, noscript, iframe, svg, nav, footer, aside').remove();

  const title = $('title').first().text().trim();
  const metaDesc = $('meta[name="description"]').attr('content')?.trim() || '';
  const bodyText = ($('main').text() || $('article').text() || $('body').text() || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT_CHARS);

  if (!bodyText) {
    throw new AppError(`Could not extract readable text from "${rawUrl}".`, {
      status: 400,
      code: 'EMPTY_WEB_CONTENT',
    });
  }

  return {
    title: title || finalUrl,
    text: [title ? `Title: ${title}` : '', metaDesc ? `Summary: ${metaDesc}` : '', bodyText]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, MAX_TEXT_CHARS),
  };
}

/**
 * Process all multi-source contexts (uploaded files, public media/file URLs,
 * YouTube URLs with transcript language, website URLs, plain text, markdown)
 * into combined prompt text + multimodal file parts.
 */
export async function processQuizContexts({ contexts = [], uploadedFiles = [] } = {}) {
  const textSections = [];
  const mediaFiles = [...uploadedFiles];
  let remoteTotalBytes = uploadedFiles.reduce((sum, f) => sum + (f.size || 0), 0);

  for (const ctx of contexts) {
    if (!ctx || typeof ctx !== 'object') continue;
    const type = String(ctx.type || '');

    if (type === 'text' || type === 'markdown') {
      const content = String(ctx.content || '').trim().slice(0, MAX_TEXT_CHARS);
      if (content) {
        const label = ctx.label ? ` (${ctx.label})` : '';
        textSections.push(`--- ${type === 'markdown' ? 'Markdown' : 'Text'} Context${label} ---\n${content}`);
      }
    } else if (type === 'youtube') {
      const { videoId, text } = await fetchYouTubeTranscriptText(ctx.url, ctx.transcriptLang || 'en');
      textSections.push(
        `--- YouTube Video Transcript (${videoId}, requested lang: ${ctx.transcriptLang || 'en'}) ---\n${text}`
      );
    } else if (type === 'web_url') {
      const { title, text } = await fetchWebsiteText(ctx.url);
      textSections.push(`--- Webpage Context: ${title} (${ctx.url}) ---\n${text}`);
    } else if (type === 'media_url' || type === 'image_url' || type === 'video_url' || type === 'file_url') {
      const { buffer, contentType, finalUrl } = await fetchBufferWithLimit(
        ctx.url,
        MAX_AI_FILE_BYTES
      );
      remoteTotalBytes += buffer.length;
      if (remoteTotalBytes > MAX_AI_TOTAL_BYTES) {
        throw new AppError(
          `Combined attached media exceeds the ${MAX_AI_TOTAL_BYTES / (1024 * 1024)} MB total limit.`,
          { status: 400, code: 'TOTAL_UPLOAD_TOO_LARGE' }
        );
      }
      const pathname = new URL(finalUrl).pathname;
      const filename = pathname.split('/').filter(Boolean).pop() || ctx.label || 'remote-file';
      const normalized = await normalizeBufferAttachment({
        buffer,
        name: filename,
        mimeType: contentType,
      });
      mediaFiles.push(normalized);
    }
  }

  return {
    combinedContextText: textSections.join('\n\n'),
    mediaFiles,
  };
}
