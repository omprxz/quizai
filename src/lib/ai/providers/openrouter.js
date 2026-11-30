import { parseApiKeyPool } from '../config.js';
import {
  AiEmptyResponseError,
  AiModelUnsupportedError,
  AiProviderAuthError,
  AiSafetyBlockedError,
  AiTransientError,
} from '../errors.js';
import { zodToCleanJsonSchema } from '../schemas.js';

const OPENROUTER_URL =
  process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1/chat/completions';

function parseRetryAfterMs(headerVal) {
  if (!headerVal) return null;
  const seconds = Number(headerVal);
  if (!Number.isNaN(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 30000);
  }
  const dateMs = Date.parse(headerVal);
  if (!Number.isNaN(dateMs)) {
    return Math.min(Math.max(0, dateMs - Date.now()), 30000);
  }
  return null;
}

function buildUserContent(prompt, files = [], { includeNativePdf = true } = {}) {
  if (files.some((f) => f.isVideo)) {
    throw new AiModelUnsupportedError(
      'OpenRouter model adapter does not support raw video attachments.',
      { provider: 'openrouter', status: 400 }
    );
  }
  const hasBinaryFiles = files.some((f) => f.isImage || (f.isPdf && includeNativePdf));
  const textBlocks = [];
  if (prompt) textBlocks.push(prompt);

  for (const file of files) {
    if (file.isText && file.extractedText) {
      textBlocks.push(`\n--- File: ${file.name} ---\n${file.extractedText}\n`);
    } else if (file.isPdf && file.extractedText) {
      textBlocks.push(`\n--- Extracted PDF Text (${file.name}) ---\n${file.extractedText}\n`);
    }
  }

  if (!hasBinaryFiles) {
    return textBlocks.join('\n');
  }

  const content = [{ type: 'text', text: textBlocks.join('\n') }];
  for (const file of files) {
    if (file.isImage) {
      content.push({
        type: 'image_url',
        image_url: {
          url: `data:${file.mimeType};base64,${file.base64}`,
        },
      });
    } else if (file.isPdf && includeNativePdf) {
      content.push({
        type: 'file',
        file: {
          filename: file.name,
          file_data: `data:application/pdf;base64,${file.base64}`,
        },
      });
    }
  }
  return content;
}

function isSchemaModeRejection(status, message) {
  if (status !== 400 && status !== 422) return false;
  const lower = String(message || '').toLowerCase();
  return (
    lower.includes('response_format') ||
    lower.includes('json_schema') ||
    lower.includes('structured') ||
    lower.includes('schema')
  );
}

function isModalityRejection(status, message) {
  if (status !== 400 && status !== 404 && status !== 422) return false;
  const lower = String(message || '').toLowerCase();
  return (
    lower.includes('image') ||
    lower.includes('vision') ||
    lower.includes('multimodal') ||
    lower.includes('file') ||
    lower.includes('pdf') ||
    lower.includes('media')
  );
}

async function callOpenRouterOnce({
  apiKey,
  model,
  messages,
  temperature,
  maxOutputTokens,
  responseFormat,
  signal,
}) {
  const referer = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxOutputTokens,
    ...(responseFormat ? { response_format: responseFormat } : {}),
  };

  let res;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': referer,
        'X-Title': 'QuizAI',
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    throw new AiTransientError(`OpenRouter network/timeout error: ${err?.message || err}`, {
      status: 503,
      cause: err,
    });
  }

  const rawText = await res.text();
  let json = null;
  try {
    json = JSON.parse(rawText);
  } catch {
    json = null;
  }

  if (!res.ok) {
    const errMsg = json?.error?.message || rawText.slice(0, 300) || `HTTP ${res.status}`;
    const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));

    if (res.status === 401 || res.status === 403) {
      throw new AiProviderAuthError(`OpenRouter auth failed: ${errMsg}`, {
        provider: 'openrouter',
        status: res.status,
      });
    }
    if (res.status === 429 || res.status >= 500 || res.status === 408) {
      throw new AiTransientError(`OpenRouter HTTP ${res.status}: ${errMsg}`, {
        status: res.status,
        retryAfterMs,
      });
    }
    if (res.status === 404) {
      throw new AiModelUnsupportedError(`OpenRouter model not found: ${errMsg}`, { status: 404 });
    }
    const err = new Error(errMsg);
    err.httpStatus = res.status;
    throw err;
  }

  const choice = json?.choices?.[0];
  if (choice?.finish_reason === 'content_filter') {
    throw new AiSafetyBlockedError('OpenRouter content filter blocked output');
  }

  const content = choice?.message?.content;
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text) {
    throw new AiEmptyResponseError('OpenRouter returned empty response text');
  }

  return {
    text,
    usage: json?.usage || null,
    model: json?.model || model,
    provider: 'openrouter',
  };
}

export async function generateWithOpenRouter({
  model,
  apiKey: overrideApiKey,
  systemPrompt,
  prompt,
  messages,
  files = [],
  schema,
  temperature = 0.4,
  maxOutputTokens = 8192,
  signal,
}) {
  const apiKey = (
    overrideApiKey ||
    parseApiKeyPool(process.env.OPENROUTER_API_KEY)[0] ||
    ''
  ).trim();
  if (!apiKey) {
    throw new AiProviderAuthError('OPENROUTER_API_KEY is not configured', {
      provider: 'openrouter',
      status: 401,
    });
  }

  const baseMessages = [];
  if (systemPrompt) {
    baseMessages.push({ role: 'system', content: systemPrompt });
  }

  if (Array.isArray(messages) && messages.length > 0) {
    for (let i = 0; i < messages.length; i++) {
      const m = messages[i];
      if (i === 0 && m.role === 'user' && files.length > 0) {
        baseMessages.push({ role: 'user', content: buildUserContent(m.content, files) });
      } else {
        baseMessages.push({ role: m.role, content: m.content });
      }
    }
  } else {
    baseMessages.push({ role: 'user', content: buildUserContent(prompt, files) });
  }

  const jsonSchemaFormat = schema
    ? {
        type: 'json_schema',
        json_schema: {
          name: 'quizai_output',
          strict: true,
          schema: zodToCleanJsonSchema(schema),
        },
      }
    : { type: 'json_object' };

  try {
    return await callOpenRouterOnce({
      apiKey,
      model,
      messages: baseMessages,
      temperature,
      maxOutputTokens,
      responseFormat: jsonSchemaFormat,
      signal,
    });
  } catch (err) {
    if (
      err instanceof AiProviderAuthError ||
      err instanceof AiTransientError ||
      err instanceof AiModelUnsupportedError ||
      err instanceof AiSafetyBlockedError ||
      err instanceof AiEmptyResponseError
    ) {
      throw err;
    }

    const status = err?.httpStatus || 400;
    const msg = err?.message || '';

    // If model has PDF extracted text fallback and native PDF file block was rejected, retry with text-only PDF content
    const hasPdfWithText = files.some((f) => f.isPdf && f.extractedText);
    const hasImages = files.some((f) => f.isImage);
    if (isModalityRejection(status, msg) && hasPdfWithText && !hasImages) {
      const textOnlyMessages = baseMessages.map((m, idx) =>
        idx === (systemPrompt ? 1 : 0) && m.role === 'user'
          ? { role: 'user', content: buildUserContent(prompt, files, { includeNativePdf: false }) }
          : m
      );
      try {
        return await callOpenRouterOnce({
          apiKey,
          model,
          messages: textOnlyMessages,
          temperature,
          maxOutputTokens,
          responseFormat: { type: 'json_object' },
          signal,
        });
      } catch (innerErr) {
        if (innerErr?.httpStatus && isModalityRejection(innerErr.httpStatus, innerErr.message)) {
          throw new AiModelUnsupportedError(innerErr.message, { status: innerErr.httpStatus });
        }
        if (innerErr instanceof AiTransientError || innerErr instanceof AiProviderAuthError) {
          throw innerErr;
        }
      }
    }

    if (isModalityRejection(status, msg)) {
      throw new AiModelUnsupportedError(`Model does not support multimodal input: ${msg}`, { status });
    }

    // Downgrade json_schema -> plain prompt-guided JSON for free/open models that don't support response_format
    if (isSchemaModeRejection(status, msg)) {
      try {
        return await callOpenRouterOnce({
          apiKey,
          model,
          messages: baseMessages,
          temperature,
          maxOutputTokens,
          responseFormat: undefined,
          signal,
        });
      } catch (fallbackErr) {
        if (
          fallbackErr instanceof AiProviderAuthError ||
          fallbackErr instanceof AiTransientError ||
          fallbackErr instanceof AiModelUnsupportedError ||
          fallbackErr instanceof AiSafetyBlockedError ||
          fallbackErr instanceof AiEmptyResponseError
        ) {
          throw fallbackErr;
        }
        throw new AiModelUnsupportedError(fallbackErr?.message || msg, {
          status: fallbackErr?.httpStatus || status,
        });
      }
    }

    throw new AiModelUnsupportedError(`OpenRouter request error (${status}): ${msg}`, { status });
  }
}
