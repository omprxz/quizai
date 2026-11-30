import { describe, it, expect } from 'vitest';
import { parseModelEntry, resolveAiConfig } from '@/lib/ai/config';
import { extractJsonString, parseJsonDefensive, validateQuizPayload } from '@/lib/ai/schemas';

describe('AI Env Configuration & Prefix Parsing', () => {
  it('parses provider:model strictly on first colon for gemini/openrouter only', () => {
    expect(parseModelEntry('openrouter:nvidia/nemotron-3.5-super-vl:free', 'gemini')).toEqual({
      provider: 'openrouter',
      model: 'nvidia/nemotron-3.5-super-vl:free',
      id: 'openrouter:nvidia/nemotron-3.5-super-vl:free',
    });

    expect(parseModelEntry('google/gemma-4-31b-it:free', 'openrouter')).toEqual({
      provider: 'openrouter',
      model: 'google/gemma-4-31b-it:free',
      id: 'openrouter:google/gemma-4-31b-it:free',
    });

    expect(parseModelEntry('gemini:gemini-2.5-flash', 'openrouter')).toEqual({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      id: 'gemini:gemini-2.5-flash',
    });

    expect(parseModelEntry('some-model:free', 'openrouter')).toEqual({
      provider: 'openrouter',
      model: 'some-model:free',
      id: 'openrouter:some-model:free',
    });

    expect(() => parseModelEntry('gemini:', 'openrouter')).toThrow(/missing model ID/);
  });

  it('resolves priority order, deduplicates, accepts JSON array, and skips missing keys', () => {
    const cfg = resolveAiConfig(
      {
        AI_DEFAULT_PROVIDER: 'openrouter',
        AI_MODELS:
          '["openrouter:m1:free", "m2:free", "openrouter:m1:free", "gemini:g1"]',
        OPENROUTER_API_KEY: 'or-key',
      },
      { logMissing: false }
    );

    expect(cfg.fullChain.map((x) => x.id)).toEqual([
      'openrouter:m1:free',
      'openrouter:m2:free',
      'gemini:g1',
    ]);
    expect(cfg.activeChain.map((x) => x.id)).toEqual([
      'openrouter:m1:free',
      'openrouter:m2:free',
    ]);
    expect(cfg.warnings.length).toBe(1);
  });

  it('uses per-provider lists when AI_MODELS is unset respecting AI_DEFAULT_PROVIDER', () => {
    const cfg = resolveAiConfig(
      {
        AI_DEFAULT_PROVIDER: 'gemini',
        GEMINI_MODELS: 'g-primary,g-backup',
        OPENROUTER_MODELS: 'or-backup:free',
        GEMINI_API_KEY: 'g-key',
        OPENROUTER_API_KEY: 'or-key',
      },
      { logMissing: false }
    );
    expect(cfg.activeChain.map((x) => x.id)).toEqual([
      'gemini:g-primary',
      'gemini:g-backup',
      'openrouter:or-backup:free',
    ]);
  });

  it('parses OPENROUTER_API_KEYS and GEMINI_API_KEYS arrays and supports BYOK userKeys override', () => {
    const cfg = resolveAiConfig(
      {
        AI_DEFAULT_PROVIDER: 'openrouter',
        AI_MODELS: 'openrouter:m1:free,gemini:g1',
        OPENROUTER_API_KEYS: '["or-k1","or-k2","or-k1"]',
        GEMINI_API_KEYS: 'gem-k1, gem-k2',
      },
      { logMissing: false }
    );
    expect(cfg.keyCounts).toEqual({ openrouter: 2, gemini: 2 });
    expect(cfg.keyPools.openrouter).toEqual(['or-k1', 'or-k2']);
    expect(cfg.keyPools.gemini).toEqual(['gem-k1', 'gem-k2']);

    const byokCfg = resolveAiConfig(
      {
        AI_DEFAULT_PROVIDER: 'openrouter',
        AI_MODELS: 'openrouter:m1:free,gemini:g1',
      },
      { logMissing: false, userKeys: { openrouter: 'user-or-key' } }
    );
    expect(byokCfg.activeChain.map((x) => x.id)).toEqual(['openrouter:m1:free']);
    expect(byokCfg.keyPools.openrouter).toEqual(['user-or-key']);
  });

  it('fails fast when chain is empty', () => {
    expect(() => resolveAiConfig({ AI_MODELS: '' }, { allowEmpty: false, logMissing: false })).toThrow(
      /empty/i
    );
  });
});

describe('AI Structured JSON Extraction & Validation', () => {
  it('strips markdown fences and repairs minor JSON issues', () => {
    const raw = 'Here is your quiz:\n```json\n{"quiz": {"meta": {"title": "Bio", "category": "Science"}, "questions": [],}}\n```';
    const extracted = extractJsonString(raw);
    expect(extracted.startsWith('{')).toBe(true);
    const repaired = parseJsonDefensive(raw);
    expect(repaired.quiz.meta.title).toBe('Bio');
  });

  it('validates option IDs, answer references, and question count', () => {
    const validPayload = {
      quiz: {
        meta: { title: 'Math', category: 'Math', description: 'Basics' },
        questions: [
          {
            question_type: 'single_correct',
            question_text: '2 + 2 = ?',
            options: [
              { id: 1, text: '3' },
              { id: 2, text: '4' },
            ],
            correct_answers: [2],
            reason: '2 plus 2 is 4.',
          },
        ],
      },
    };

    expect(validateQuizPayload(validPayload, { expectedCount: 1 }).quiz.questions.length).toBe(1);
    expect(() => validateQuizPayload(validPayload, { expectedCount: 2 })).toThrow(/Expected 2/);

    const badRef = structuredClone(validPayload);
    badRef.quiz.questions[0].correct_answers = [99];
    expect(() => validateQuizPayload(badRef)).toThrow(/existing option ids/);
  });
});
