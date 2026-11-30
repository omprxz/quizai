import { GoogleGenAI, HarmCategory, HarmBlockThreshold } from '@google/genai';
import { parseApiKeyPool } from '../config.js';
import {
  AiEmptyResponseError,
  AiModelUnsupportedError,
  AiProviderAuthError,
  AiSafetyBlockedError,
  AiTransientError,
} from '../errors.js';
import { zodToCleanJsonSchema } from '../schemas.js';

const EDUCATION_SAFETY_SETTINGS = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
];

function classifyGeminiError(err) {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();

  if (status === 401 || status === 403 || lower.includes('api_key_invalid') || lower.includes('permission')) {
    return new AiProviderAuthError(`Gemini auth failed: ${msg}`, {
      provider: 'gemini',
      status: status || 401,
    });
  }

  if (
    status === 404 ||
    lower.includes('not found') ||
    lower.includes('does not support') ||
    lower.includes('unsupported')
  ) {
    return new AiModelUnsupportedError(`Gemini model unsupported: ${msg}`, { status: status || 400 });
  }

  if (status === 429 || status >= 500 || err?.name === 'AbortError' || lower.includes('timeout') || lower.includes('fetch')) {
    return new AiTransientError(`Gemini transient error: ${msg}`, {
      status: status || 503,
      cause: err,
    });
  }

  return new AiModelUnsupportedError(`Gemini request rejected: ${msg}`, { status: status || 400 });
}

export async function generateWithGemini({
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
    parseApiKeyPool(process.env.GEMINI_API_KEY)[0] ||
    ''
  ).trim();
  if (!apiKey) {
    throw new AiProviderAuthError('GEMINI_API_KEY is not configured', {
      provider: 'gemini',
      status: 401,
    });
  }

  const ai = new GoogleGenAI({ apiKey });

  const parts = [];
  if (Array.isArray(messages) && messages.length > 0) {
    for (const m of messages) {
      parts.push({ text: `${m.role === 'assistant' ? 'Previous output' : 'Instruction'}: ${m.content}` });
    }
  } else if (prompt) {
    parts.push({ text: prompt });
  }

  for (const file of files) {
    if (file.isText && file.extractedText) {
      parts.push({ text: `\n--- File: ${file.name} ---\n${file.extractedText}\n` });
    } else if (file.base64 && (file.isImage || file.isPdf || file.isVideo)) {
      parts.push({
        inlineData: {
          data: file.base64,
          mimeType: file.mimeType,
        },
      });
    }
  }

  const config = {
    temperature,
    maxOutputTokens,
    safetySettings: EDUCATION_SAFETY_SETTINGS,
    responseMimeType: 'application/json',
    ...(systemPrompt ? { systemInstruction: systemPrompt } : {}),
    ...(signal ? { abortSignal: signal } : {}),
  };

  if (schema) {
    config.responseJsonSchema = zodToCleanJsonSchema(schema);
  }

  let response;
  try {
    response = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts }],
      config,
    });
  } catch (err) {
    throw classifyGeminiError(err);
  }

  const finishReason = response?.candidates?.[0]?.finishReason;
  const blockReason = response?.promptFeedback?.blockReason;
  if (blockReason || finishReason === 'SAFETY' || finishReason === 'RECITATION') {
    throw new AiSafetyBlockedError(`Gemini safety block (${blockReason || finishReason})`);
  }

  const text = typeof response?.text === 'string' ? response.text.trim() : '';
  if (!text) {
    throw new AiEmptyResponseError('Gemini returned empty response text');
  }

  return {
    text,
    usage: response?.usageMetadata || null,
    model,
    provider: 'gemini',
  };
}
