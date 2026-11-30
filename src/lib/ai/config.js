import crypto from 'node:crypto';
import { z } from 'zod';
import { AiConfigError } from './errors.js';
import logger from '../logger.js';

export const VALID_PROVIDERS = ['gemini', 'openrouter'];

const globalForAiConfig = globalThis;
if (!globalForAiConfig.__quizaiLoggedMissingKeys) {
  globalForAiConfig.__quizaiLoggedMissingKeys = new Set();
}

const aiEnvSchema = z.object({
  AI_DEFAULT_PROVIDER: z.enum(['gemini', 'openrouter']).default('openrouter'),
  AI_MODELS: z.string().optional().default(''),
  OPENROUTER_MODELS: z.string().optional().default(''),
  GEMINI_MODELS: z.string().optional().default(''),
  OPENROUTER_FREE_MODEL: z.string().optional().default(''),
  OPENROUTER_PAID_MODEL: z.string().optional().default(''),
  AI_TEMPERATURE: z.coerce.number().min(0).max(1.2).default(0.4),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(32768).default(8192),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(45000),
  AI_MAX_RETRIES_PER_MODEL: z.coerce.number().int().min(0).max(5).default(2),
  AI_COOLDOWN_SECONDS: z.coerce.number().int().min(5).max(3600).default(120),
});

function parseRawList(raw, fieldName = 'list') {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || '').trim()).filter(Boolean);
  }
  const trimmed = String(raw || '').trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr)) {
        return arr.map((x) => String(x || '').trim()).filter(Boolean);
      }
    } catch {
      throw new AiConfigError(`${fieldName} JSON array is malformed.`);
    }
  }

  return trimmed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Parse comma-separated or JSON-array API keys env vars and merge with single-key fallback.
 */
export function parseApiKeyPool(...sources) {
  const seen = new Set();
  const pool = [];
  for (const src of sources) {
    if (!src) continue;
    let entries = [];
    try {
      entries = parseRawList(src, 'API_KEYS');
    } catch {
      entries = String(src)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    for (const k of entries) {
      if (!seen.has(k)) {
        seen.add(k);
        pool.push(k);
      }
    }
  }
  return pool;
}

/**
 * Return a cryptographically randomly shuffled copy of an API key pool
 * for random key rotation per request.
 */
export function shuffleKeyPool(keys = []) {
  const arr = [...keys];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Resolve per-provider API key pools. User-supplied browser keys override env pools
 * for that specific provider; missing user keys fall back to env pools.
 */
export function getProviderKeyPools(envSource = process.env, userKeys = null) {
  const userGemini = userKeys?.gemini ? String(userKeys.gemini).trim() : '';
  const userOpenRouter = userKeys?.openrouter ? String(userKeys.openrouter).trim() : '';

  const geminiPool = userGemini
    ? [userGemini]
    : parseApiKeyPool(envSource.GEMINI_API_KEYS, envSource.GEMINI_API_KEY, envSource.GEMINI_APIS);

  const openrouterPool = userOpenRouter
    ? [userOpenRouter]
    : parseApiKeyPool(envSource.OPENROUTER_API_KEYS, envSource.OPENROUTER_API_KEY);

  return {
    gemini: geminiPool,
    openrouter: openrouterPool,
  };
}

/**
 * Parse a model entry using the strict prefix rule:
 * Only treat the text before the FIRST colon as a provider if it is
 * exactly "gemini" or "openrouter".
 */
export function parseModelEntry(entry, defaultProvider) {
  const clean = String(entry || '').trim();
  if (!clean) return null;
  if (/\s/.test(clean)) {
    throw new AiConfigError(`Malformed AI model entry "${clean}": whitespace is not allowed.`);
  }

  const colonIdx = clean.indexOf(':');
  if (colonIdx !== -1) {
    const prefix = clean.slice(0, colonIdx).toLowerCase();
    const rest = clean.slice(colonIdx + 1).trim();

    if (prefix === 'gemini' || prefix === 'openrouter') {
      if (!rest) {
        throw new AiConfigError(`Malformed AI model entry "${clean}": missing model ID after "${prefix}:".`);
      }
      return {
        provider: prefix,
        model: rest,
        id: `${prefix}:${rest}`,
      };
    }
  }

  return {
    provider: defaultProvider,
    model: clean,
    id: `${defaultProvider}:${clean}`,
  };
}

export function getProviderKeys(envSource = process.env, userKeys = null) {
  const pools = getProviderKeyPools(envSource, userKeys);
  return {
    gemini: pools.gemini.length > 0,
    openrouter: pools.openrouter.length > 0,
    counts: {
      gemini: pools.gemini.length,
      openrouter: pools.openrouter.length,
    },
  };
}

function logMissingKeysOnce(keys) {
  for (const provider of VALID_PROVIDERS) {
    if (!keys[provider] && !globalForAiConfig.__quizaiLoggedMissingKeys.has(provider)) {
      globalForAiConfig.__quizaiLoggedMissingKeys.add(provider);
      logger.info(`AI provider "${provider}" API key is not set; skipping silently.`);
    }
  }
}

/**
 * Read, parse, deduplicate, and validate the AI model chain and knobs.
 */
export function resolveAiConfig(
  envSource = process.env,
  { allowEmpty = false, logMissing = true, userKeys = null } = {}
) {
  const parsed = aiEnvSchema.safeParse({
    AI_DEFAULT_PROVIDER: envSource.AI_DEFAULT_PROVIDER || undefined,
    AI_MODELS: envSource.AI_MODELS || '',
    OPENROUTER_MODELS: envSource.OPENROUTER_MODELS || '',
    GEMINI_MODELS: envSource.GEMINI_MODELS || '',
    OPENROUTER_FREE_MODEL: envSource.OPENROUTER_FREE_MODEL || '',
    OPENROUTER_PAID_MODEL: envSource.OPENROUTER_PAID_MODEL || '',
    AI_TEMPERATURE: envSource.AI_TEMPERATURE || undefined,
    AI_MAX_OUTPUT_TOKENS: envSource.AI_MAX_OUTPUT_TOKENS || undefined,
    AI_REQUEST_TIMEOUT_MS: envSource.AI_REQUEST_TIMEOUT_MS || undefined,
    AI_MAX_RETRIES_PER_MODEL: envSource.AI_MAX_RETRIES_PER_MODEL || undefined,
    AI_COOLDOWN_SECONDS: envSource.AI_COOLDOWN_SECONDS || undefined,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new AiConfigError(`Invalid AI environment configuration: ${issues}`);
  }

  const cfg = parsed.data;
  const keyPools = getProviderKeyPools(envSource, userKeys);
  const keys = {
    gemini: keyPools.gemini.length > 0,
    openrouter: keyPools.openrouter.length > 0,
  };
  if (logMissing && !userKeys?.gemini && !userKeys?.openrouter) {
    logMissingKeysOnce(keys);
  }

  const rawEntries = parseRawList(cfg.AI_MODELS, 'AI_MODELS');
  const warnings = [];
  const seen = new Set();
  const fullChain = [];

  if (rawEntries.length > 0) {
    for (const rawEntry of rawEntries) {
      const item = parseModelEntry(rawEntry, cfg.AI_DEFAULT_PROVIDER);
      if (!item) continue;
      if (seen.has(item.id)) {
        warnings.push(`Duplicate model entry ignored: ${item.id}`);
        continue;
      }
      seen.add(item.id);
      fullChain.push({ ...item, available: keys[item.provider] });
    }
  } else {
    const openrouterRaw = parseRawList(cfg.OPENROUTER_MODELS, 'OPENROUTER_MODELS');
    if (openrouterRaw.length === 0) {
      if (cfg.OPENROUTER_FREE_MODEL) openrouterRaw.push(cfg.OPENROUTER_FREE_MODEL);
      if (cfg.OPENROUTER_PAID_MODEL) openrouterRaw.push(cfg.OPENROUTER_PAID_MODEL);
    }
    const geminiRaw = parseRawList(cfg.GEMINI_MODELS, 'GEMINI_MODELS');

    const providerOrder =
      cfg.AI_DEFAULT_PROVIDER === 'gemini'
        ? [
            { provider: 'gemini', list: geminiRaw },
            { provider: 'openrouter', list: openrouterRaw },
          ]
        : [
            { provider: 'openrouter', list: openrouterRaw },
            { provider: 'gemini', list: geminiRaw },
          ];

    for (const group of providerOrder) {
      for (const rawEntry of group.list) {
        const item = parseModelEntry(rawEntry, group.provider);
        if (!item) continue;
        if (seen.has(item.id)) {
          warnings.push(`Duplicate model entry ignored: ${item.id}`);
          continue;
        }
        seen.add(item.id);
        fullChain.push({ ...item, available: keys[item.provider] });
      }
    }
  }

  const activeChain = fullChain.filter((m) => m.available);

  if (!allowEmpty && fullChain.length === 0) {
    throw new AiConfigError(
      'AI model chain is empty. Configure AI_MODELS (or OPENROUTER_MODELS / GEMINI_MODELS) in your environment.'
    );
  }

  if (!allowEmpty && activeChain.length === 0) {
    throw new AiConfigError(
      'No configured AI models have an active API key. Add your own key in Settings or set OPENROUTER_API_KEYS / GEMINI_API_KEYS.'
    );
  }

  return {
    defaultProvider: cfg.AI_DEFAULT_PROVIDER,
    temperature: cfg.AI_TEMPERATURE,
    maxOutputTokens: cfg.AI_MAX_OUTPUT_TOKENS,
    requestTimeoutMs: cfg.AI_REQUEST_TIMEOUT_MS,
    maxRetriesPerModel: cfg.AI_MAX_RETRIES_PER_MODEL,
    cooldownSeconds: cfg.AI_COOLDOWN_SECONDS,
    keys,
    keyCounts: {
      gemini: keyPools.gemini.length,
      openrouter: keyPools.openrouter.length,
    },
    keyPools,
    fullChain,
    activeChain,
    warnings,
  };
}
