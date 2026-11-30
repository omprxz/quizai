import { describe, it, expect } from 'vitest';
import { emailSchema, escapeRegex, normalizeEmail } from '@/lib/validation';
import { evaluatePasswordStrength, assertStrongPassword } from '@/lib/password';
import { jaroWinklerDistance } from '@/lib/similarity';
import { calculateLevelFromXp, computeSm2Update } from '@/lib/gamification';

describe('Validation & Password Policy', () => {
  it('accepts modern TLDs (.store, .info) and normalizes emails', () => {
    expect(emailSchema.parse('  Alice@Example.STORE  ')).toBe('alice@example.store');
    expect(emailSchema.parse('bob@domain.info')).toBe('bob@domain.info');
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    expect(normalizeEmail(' Test@QuizAI.App ')).toBe('test@quizai.app');
  });

  it('escapes regex metacharacters to prevent ReDoS/injection', () => {
    expect(escapeRegex('a+b*(c)?[d]')).toBe('a\\+b\\*\\(c\\)\\?\\[d\\]');
  });

  it('enforces normal password rules and blocks common passwords', () => {
    expect(assertStrongPassword('short').ok).toBe(false);
    expect(assertStrongPassword('onlyletters').ok).toBe(false);
    expect(assertStrongPassword('password123').ok).toBe(false);
    expect(evaluatePasswordStrength('password123').color).toBe('red');

    expect(assertStrongPassword('myquiz2026').ok).toBe(true);
    const strong = assertStrongPassword('QuizAI#2026Strong!');
    expect(strong.ok).toBe(true);
    expect(strong.result.color).toBe('green');
    expect(strong.result.score).toBe(4);
  });
});

describe('Subjective Similarity & Gamification', () => {
  it('computes Jaro-Winkler similarity cleanly', () => {
    expect(jaroWinklerDistance('Photosynthesis', 'photosynthesis')).toBe(1);
    expect(jaroWinklerDistance('hello', '')).toBe(0);
    expect(jaroWinklerDistance('mitochondria', 'mitochondrion')).toBeGreaterThan(0.85);
  });

  it('updates SM-2 intervals and ease factors accurately', () => {
    const firstGood = computeSm2Update({ repetitions: 0, intervalDays: 0, easeFactor: 2.5 }, 4);
    expect(firstGood.repetitions).toBe(1);
    expect(firstGood.intervalDays).toBe(1);

    const secondGood = computeSm2Update(firstGood, 4);
    expect(secondGood.repetitions).toBe(2);
    expect(secondGood.intervalDays).toBe(6);

    const lapsed = computeSm2Update(secondGood, 0);
    expect(lapsed.repetitions).toBe(0);
    expect(lapsed.intervalDays).toBe(1);
    expect(lapsed.easeFactor).toBeGreaterThanOrEqual(1.3);
  });

  it('calculates levels from XP', () => {
    expect(calculateLevelFromXp(0)).toBe(1);
    expect(calculateLevelFromXp(100)).toBe(2);
    expect(calculateLevelFromXp(400)).toBe(3);
  });
});
