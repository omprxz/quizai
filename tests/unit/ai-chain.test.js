import { describe, it, expect, beforeEach } from 'vitest';
import { runAiChain } from '@/lib/ai/chain';
import { resetCircuitBreakers } from '@/lib/ai/circuitBreaker';
import {
  AiModelUnsupportedError,
  AiProviderAuthError,
  AiTransientError,
  AiUnavailableError,
} from '@/lib/ai/errors';
import { quizOutputSchema, validateQuizPayload } from '@/lib/ai/schemas';

const SAMPLE_VALID_JSON = JSON.stringify({
  quiz: {
    meta: { title: 'Sample', category: 'Science', description: 'Desc' },
    questions: [
      {
        question_type: 'single_correct',
        question_text: 'Water formula?',
        options: [
          { id: 1, text: 'H2O' },
          { id: 2, text: 'CO2' },
        ],
        correct_answers: [1],
        reason: 'Water is H2O.',
      },
    ],
  },
});

const baseEnv = {
  AI_DEFAULT_PROVIDER: 'openrouter',
  AI_MODELS: 'openrouter:free-1:free,openrouter:paid-1,gemini:gem-1',
  OPENROUTER_API_KEY: 'test-or-key',
  GEMINI_API_KEY: 'test-gem-key',
  AI_MAX_RETRIES_PER_MODEL: '1',
  AI_REQUEST_TIMEOUT_MS: '5000',
  AI_COOLDOWN_SECONDS: '60',
};

describe('AI Fallback Chain Engine', () => {
  beforeEach(() => {
    resetCircuitBreakers();
  });

  it('returns primary model result on success', async () => {
    const res = await runAiChain({
      prompt: 'Make quiz',
      schema: quizOutputSchema,
      validateFn: (o) => validateQuizPayload(o, { expectedCount: 1 }),
      envSource: baseEnv,
      providersOverride: {
        openrouter: {
          generate: async ({ model }) => ({ text: SAMPLE_VALID_JSON, model, provider: 'openrouter' }),
        },
        gemini: { generate: async () => { throw new Error('Should not run'); } },
      },
    });

    expect(res.meta.provider).toBe('openrouter');
    expect(res.meta.model).toBe('free-1:free');
    expect(res.meta.attemptIndex).toBe(0);
  });

  it('retries 429 then falls back to paid model while preserving files', async () => {
    const seen = [];
    const fakeFile = { name: 'notes.pdf', mimeType: 'application/pdf', isPdf: true, base64: 'AAAA' };

    const res = await runAiChain({
      prompt: 'Make quiz from PDF',
      files: [fakeFile],
      schema: quizOutputSchema,
      validateFn: (o) => validateQuizPayload(o, { expectedCount: 1 }),
      envSource: baseEnv,
      providersOverride: {
        openrouter: {
          generate: async ({ model, files }) => {
            seen.push({ model, fileCount: files.length });
            if (model === 'free-1:free') {
              throw new AiTransientError('Rate limited', { status: 429, retryAfterMs: 10 });
            }
            return { text: SAMPLE_VALID_JSON, model, provider: 'openrouter' };
          },
        },
        gemini: { generate: async () => { throw new Error('Should not reach gemini'); } },
      },
    });

    expect(res.meta.model).toBe('paid-1');
    expect(res.meta.attemptIndex).toBe(1);
    expect(seen).toEqual([
      { model: 'free-1:free', fileCount: 1 },
      { model: 'free-1:free', fileCount: 1 }, // 1 retry
      { model: 'paid-1', fileCount: 1 }, // files preserved on hop!
    ]);
  });

  it('repairs malformed JSON once, then falls back if still invalid', async () => {
    let repairCalled = false;
    const res = await runAiChain({
      prompt: 'Make quiz',
      schema: quizOutputSchema,
      validateFn: (o) => validateQuizPayload(o, { expectedCount: 1 }),
      envSource: baseEnv,
      providersOverride: {
        openrouter: {
          generate: async ({ model, messages }) => {
            if (model === 'free-1:free') {
              if (messages) repairCalled = true;
              return { text: '{"broken": true}', model, provider: 'openrouter' };
            }
            return { text: SAMPLE_VALID_JSON, model, provider: 'openrouter' };
          },
        },
        gemini: { generate: async () => ({ text: SAMPLE_VALID_JSON, model: 'gem-1', provider: 'gemini' }) },
      },
    });

    expect(repairCalled).toBe(true);
    expect(res.meta.model).toBe('paid-1');
  });

  it('skips entire provider on 401 auth failure and falls back to Gemini', async () => {
    const calledModels = [];
    const res = await runAiChain({
      prompt: 'Make quiz',
      schema: quizOutputSchema,
      validateFn: (o) => validateQuizPayload(o, { expectedCount: 1 }),
      envSource: baseEnv,
      providersOverride: {
        openrouter: {
          generate: async ({ model }) => {
            calledModels.push(model);
            throw new AiProviderAuthError('Invalid key', { provider: 'openrouter', status: 401 });
          },
        },
        gemini: {
          generate: async ({ model }) => {
            calledModels.push(model);
            return { text: SAMPLE_VALID_JSON, model, provider: 'gemini' };
          },
        },
      },
    });

    expect(res.meta.provider).toBe('gemini');
    // paid-1 was skipped immediately after free-1:free returned 401
    expect(calledModels).toEqual(['free-1:free', 'gem-1']);
  });

  it('rotates through API key pool on 401/429 before failing over and honors BYOK userKeys', async () => {
    const seenKeys = [];
    const res = await runAiChain({
      prompt: 'Make quiz',
      schema: quizOutputSchema,
      validateFn: (o) => validateQuizPayload(o, { expectedCount: 1 }),
      envSource: {
        ...baseEnv,
        OPENROUTER_API_KEYS: '["k1","k2"]',
        OPENROUTER_API_KEY: '',
      },
      providersOverride: {
        openrouter: {
          generate: async ({ model, apiKey }) => {
            seenKeys.push(apiKey);
            if (seenKeys.length === 1) {
              throw new AiProviderAuthError('First key revoked', { provider: 'openrouter', status: 401 });
            }
            return { text: SAMPLE_VALID_JSON, model, provider: 'openrouter' };
          },
        },
        gemini: { generate: async () => { throw new Error('Should not reach gemini'); } },
      },
    });

    expect(res.meta.provider).toBe('openrouter');
    expect(seenKeys.length).toBe(2);
    expect(new Set(seenKeys).size).toBe(2);

    let byokSeen = '';
    await runAiChain({
      prompt: 'Make quiz',
      userKeys: { openrouter: 'byok-secret-key' },
      envSource: {
        ...baseEnv,
        OPENROUTER_API_KEYS: '["k1","k2"]',
      },
      providersOverride: {
        openrouter: {
          generate: async ({ model, apiKey }) => {
            byokSeen = apiKey;
            return { text: SAMPLE_VALID_JSON, model, provider: 'openrouter' };
          },
        },
      },
    });
    expect(byokSeen).toBe('byok-secret-key');
  });

  it('throws AiUnavailableError with attempt telemetry when all models fail', async () => {
    await expect(
      runAiChain({
        prompt: 'Make quiz',
        envSource: baseEnv,
        providersOverride: {
          openrouter: {
            generate: async () => {
              throw new AiModelUnsupportedError('Model 404', { status: 404 });
            },
          },
          gemini: {
            generate: async () => {
              throw new AiTransientError('500 server error', { status: 500 });
            },
          },
        },
      })
    ).rejects.toBeInstanceOf(AiUnavailableError);
  });
});
