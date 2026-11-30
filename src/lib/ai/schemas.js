import { z } from 'zod';
import { jsonrepair } from 'jsonrepair';
import { AiValidationError } from './errors.js';

const optionSchema = z.object({
  id: z.number().int().positive(),
  text: z.string().trim().min(1),
});

const rawQuestionSchema = z.object({
  question_type: z.enum(['single_correct', 'multi_correct', 'subjective']),
  question_text: z.string().trim().min(1),
  options: z.array(optionSchema).optional().default([]),
  correct_answers: z.array(z.union([z.number(), z.string()])).min(1),
  reason: z.string().optional().default(''),
  topic: z.string().optional().default(''),
  rubric: z.string().optional().default(''),
});

export const quizOutputSchema = z.object({
  quiz: z.object({
    meta: z.object({
      title: z.string().trim().min(1),
      category: z.string().trim().min(1),
      description: z.string().optional().default(''),
    }),
    questions: z.array(rawQuestionSchema).min(1),
  }),
});

export const coachAnalysisSchema = z.object({
  summary: z.string().trim().min(1),
  weakTopics: z.array(z.string().trim().min(1)).default([]),
  explanations: z
    .array(
      z.object({
        questionId: z.string().optional().default(''),
        questionText: z.string().trim().min(1),
        topic: z.string().trim().optional().default('General'),
        explanation: z.string().trim().min(1),
        tip: z.string().trim().optional().default(''),
      })
    )
    .default([]),
});

export const subjectiveGradeSchema = z.object({
  score: z.number().min(0).max(10),
  strengths: z.array(z.string().trim().min(1)).default([]),
  missingPoints: z.array(z.string().trim().min(1)).default([]),
  improvedAnswer: z.string().trim().min(1),
  feedback: z.string().trim().optional().default(''),
});

export const pingSchema = z.object({
  ok: z.boolean(),
  reply: z.string().trim().min(1),
});

/**
 * Strip markdown fences and surrounding prose to isolate JSON object/array.
 */
export function extractJsonString(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return '';

  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    return fenceMatch[1].trim();
  }

  const firstBrace = text.indexOf('{');
  const firstBracket = text.indexOf('[');
  let start = -1;
  let end = -1;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    start = firstBrace;
    end = text.lastIndexOf('}');
  } else if (firstBracket !== -1) {
    start = firstBracket;
    end = text.lastIndexOf(']');
  }

  if (start !== -1 && end > start) {
    return text.slice(start, end + 1).trim();
  }

  return text;
}

export function parseJsonDefensive(rawText) {
  const cleaned = extractJsonString(rawText);
  if (!cleaned) {
    throw new AiValidationError('Empty JSON payload from model');
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    try {
      return JSON.parse(jsonrepair(cleaned));
    } catch (err) {
      throw new AiValidationError(`Malformed JSON output: ${err.message}`);
    }
  }
}

/**
 * Validate quiz questions structurally and semantically:
 * - exact question count matches expectedCount (when provided)
 * - unique option ids per question
 * - correct_answers reference existing option ids
 * - single_correct has exactly 1 numeric answer
 * - multi_correct has 1+ numeric answers
 * - subjective has empty options and 1 string model answer
 */
export function validateQuizPayload(rawObj, { expectedCount = null } = {}) {
  const parsed = quizOutputSchema.safeParse(rawObj);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new AiValidationError(`Quiz schema validation failed: ${msg}`, parsed.error.issues);
  }

  const quiz = parsed.data.quiz;
  if (expectedCount !== null && quiz.questions.length !== expectedCount) {
    throw new AiValidationError(
      `Expected ${expectedCount} questions, got ${quiz.questions.length}.`
    );
  }

  const normalizedQuestions = quiz.questions.map((q, idx) => {
    const qLabel = `Question ${idx + 1}`;
    if (q.question_type === 'subjective') {
      const answerText = String(q.correct_answers[0] ?? '').trim();
      if (!answerText) {
        throw new AiValidationError(`${qLabel} (subjective) must include a non-empty model answer.`);
      }
      return {
        ...q,
        options: [],
        correct_answers: [answerText],
      };
    }

    if (!Array.isArray(q.options) || q.options.length < 2) {
      throw new AiValidationError(`${qLabel} (${q.question_type}) must have at least 2 options.`);
    }

    const optionIds = new Set();
    for (const opt of q.options) {
      if (optionIds.has(opt.id)) {
        throw new AiValidationError(`${qLabel} has duplicate option id ${opt.id}.`);
      }
      optionIds.add(opt.id);
    }

    const numericAnswers = [...new Set(q.correct_answers.map((a) => Number(a)))];
    if (numericAnswers.some((a) => !Number.isInteger(a) || !optionIds.has(a))) {
      throw new AiValidationError(
        `${qLabel} correct_answers (${JSON.stringify(q.correct_answers)}) must reference existing option ids.`
      );
    }

    if (q.question_type === 'single_correct' && numericAnswers.length !== 1) {
      throw new AiValidationError(
        `${qLabel} (single_correct) must have exactly 1 correct answer, got ${numericAnswers.length}.`
      );
    }

    if (q.question_type === 'multi_correct' && numericAnswers.length < 1) {
      throw new AiValidationError(`${qLabel} (multi_correct) must have at least 1 correct answer.`);
    }

    return {
      ...q,
      correct_answers: numericAnswers,
    };
  });

  return {
    quiz: {
      meta: quiz.meta,
      questions: normalizedQuestions,
    },
  };
}

export function zodToCleanJsonSchema(schema) {
  const jsonSchema = z.toJSONSchema(schema);
  if (jsonSchema && typeof jsonSchema === 'object') {
    delete jsonSchema.$schema;
  }
  return jsonSchema;
}
