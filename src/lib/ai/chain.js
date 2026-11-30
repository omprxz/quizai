import { resolveAiConfig, shuffleKeyPool } from './config.js';
import {
  AiModelUnsupportedError,
  AiProviderAuthError,
  AiTransientError,
  AiUnavailableError,
  AiValidationError,
} from './errors.js';
import { parseJsonDefensive } from './schemas.js';
import {
  isModelCoolingDown,
  recordModelFailure,
  recordModelSuccess,
} from './circuitBreaker.js';
import { generateWithGemini } from './providers/gemini.js';
import { generateWithOpenRouter } from './providers/openrouter.js';
import logger from '../logger.js';

const PROVIDERS = {
  gemini: { generate: generateWithGemini },
  openrouter: { generate: generateWithOpenRouter },
};

const globalForCap = globalThis;
if (!globalForCap.__quizaiUnsupportedVisionModels) {
  globalForCap.__quizaiUnsupportedVisionModels = new Set();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffMs(attempt, retryAfterMs = null) {
  if (retryAfterMs && retryAfterMs > 0) {
    return retryAfterMs;
  }
  const base = 400 * 2 ** attempt;
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(base + jitter, 8000);
}

async function invokeWithTimeout(fn, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('AI request timed out')), timeoutMs);
  try {
    return await fn(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Execute an AI generation request down the configured provider:model fallback chain.
 * - Randomly rotates across each provider's API key pool (or uses BYOK userKeys).
 * - Walks models strictly in priority order.
 * - Rotates to another key in the pool on 401/403/429 before giving up on the provider/model.
 * - Retries transient errors with exponential backoff + jitter.
 * - Preserves files and full request on every fallback hop.
 */
export async function runAiChain({
  systemPrompt,
  prompt,
  files = [],
  schema,
  validateFn,
  temperature,
  maxOutputTokens,
  userKeys = null,
  envSource = process.env,
  providersOverride = null,
}) {
  const config = resolveAiConfig(envSource, { allowEmpty: false, userKeys });
  const providerImpls = providersOverride || PROVIDERS;

  // Build randomly shuffled key queues per provider so keys rotate evenly across requests
  const rotatedPools = {
    gemini: shuffleKeyPool(config.keyPools.gemini),
    openrouter: shuffleKeyPool(config.keyPools.openrouter),
  };
  const keyIndexByProvider = { gemini: 0, openrouter: 0 };

  const hasImages = files.some((f) => f.isImage);
  const effectiveTemp = temperature ?? config.temperature;
  const effectiveMaxTokens = maxOutputTokens ?? config.maxOutputTokens;

  const attempts = [];
  const disabledProviders = new Set();

  for (let idx = 0; idx < config.activeChain.length; idx++) {
    const entry = config.activeChain[idx];
    const { provider, model, id: modelId } = entry;

    if (disabledProviders.has(provider)) {
      attempts.push({
        provider,
        model,
        errorClass: 'ProviderDisabledForRequest',
        durationMs: 0,
        skipped: true,
      });
      continue;
    }

    if (hasImages && globalForCap.__quizaiUnsupportedVisionModels.has(modelId)) {
      attempts.push({
        provider,
        model,
        errorClass: 'CapabilityUnsupportedVision',
        durationMs: 0,
        skipped: true,
      });
      continue;
    }

    if (isModelCoolingDown(modelId)) {
      attempts.push({
        provider,
        model,
        errorClass: 'CircuitBreakerOpen',
        durationMs: 0,
        skipped: true,
      });
      continue;
    }

    const adapter = providerImpls[provider];
    if (!adapter) continue;

    const pool = rotatedPools[provider] || [];
    if (pool.length === 0) {
      disabledProviders.add(provider);
      continue;
    }

    let succeeded = false;

    for (let retry = 0; retry <= config.maxRetriesPerModel; retry++) {
      const currentKeyIdx = keyIndexByProvider[provider] % pool.length;
      const activeApiKey = pool[currentKeyIdx];
      const startedAt = Date.now();

      try {
        const res = await invokeWithTimeout(
          (signal) =>
            adapter.generate({
              model,
              apiKey: activeApiKey,
              systemPrompt,
              prompt,
              files,
              schema,
              temperature: effectiveTemp,
              maxOutputTokens: effectiveMaxTokens,
              signal,
            }),
          config.requestTimeoutMs
        );

        let parsedObj;
        let validated;
        try {
          parsedObj = parseJsonDefensive(res.text);
          validated = validateFn ? validateFn(parsedObj) : parsedObj;
        } catch (validationErr) {
          if (validationErr instanceof AiValidationError) {
            const repairPrompt = `Your previous JSON response failed validation: ${validationErr.message}\n\nReturn ONLY corrected valid JSON matching the required schema.`;
            const repairRes = await invokeWithTimeout(
              (signal) =>
                adapter.generate({
                  model,
                  apiKey: activeApiKey,
                  systemPrompt,
                  messages: [
                    { role: 'user', content: prompt },
                    { role: 'assistant', content: res.text },
                    { role: 'user', content: repairPrompt },
                  ],
                  files,
                  schema,
                  temperature: Math.min(effectiveTemp, 0.2),
                  maxOutputTokens: effectiveMaxTokens,
                  signal,
                }),
              config.requestTimeoutMs
            );
            const repairedObj = parseJsonDefensive(repairRes.text);
            validated = validateFn ? validateFn(repairedObj) : repairedObj;
          } else {
            throw validationErr;
          }
        }

        recordModelSuccess(modelId);
        attempts.push({
          provider,
          model,
          status: 'success',
          durationMs: Date.now() - startedAt,
          retry,
        });
        succeeded = true;

        return {
          data: validated,
          rawText: res.text,
          usage: res.usage,
          meta: {
            provider,
            model: res.model || model,
            attemptIndex: idx,
            attempts,
          },
        };
      } catch (err) {
        const durationMs = Date.now() - startedAt;
        const errorClass = err?.name || 'Error';

        attempts.push({
          provider,
          model,
          errorClass,
          durationMs,
          retry,
        });

        if (err instanceof AiProviderAuthError) {
          // If more keys remain in this provider's pool, rotate to the next key and retry
          if (keyIndexByProvider[provider] + 1 < pool.length) {
            keyIndexByProvider[provider] += 1;
            continue;
          }
          disabledProviders.add(provider);
          break;
        }

        if (err instanceof AiModelUnsupportedError) {
          if (hasImages && /image|vision|multimodal/i.test(err.message)) {
            globalForCap.__quizaiUnsupportedVisionModels.add(modelId);
          }
          break;
        }

        if (err instanceof AiTransientError && retry < config.maxRetriesPerModel) {
          // Rotate key on 429/transient if pool has multiple keys
          if (pool.length > 1) {
            keyIndexByProvider[provider] += 1;
          }
          const waitMs = computeBackoffMs(retry, err.retryAfterMs);
          await sleep(waitMs);
          continue;
        }

        recordModelFailure(modelId, config.cooldownSeconds);
        break;
      }
    }

    if (succeeded) break;
  }

  logger.error('All AI models in fallback chain failed', { attempts });
  throw new AiUnavailableError(
    'AI service is currently busy or unavailable across all configured models. Please try again shortly.',
    attempts
  );
}
