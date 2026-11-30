import { resolveAiConfig } from './config.js';
import { runAiChain } from './chain.js';
import {
  coachAnalysisSchema,
  pingSchema,
  quizOutputSchema,
  subjectiveGradeSchema,
  validateQuizPayload,
} from './schemas.js';
import {
  buildAddQuestionsPrompts,
  buildQuizGenerationPrompts,
  buildStudyCoachPrompts,
  buildSubjectiveGradingPrompts,
} from './prompts.js';

export { prepareUploadedFiles } from './files.js';
export { AiConfigError, AiUnavailableError } from './errors.js';

/**
 * Safely extract optional user-supplied BYOK API keys from request headers.
 * Keys are never logged or persisted on the server.
 */
export function extractUserAiKeys(req) {
  if (!req?.headers?.get) return null;
  const openrouter = (req.headers.get('x-openrouter-api-key') || '').trim().slice(0, 256);
  const gemini = (req.headers.get('x-gemini-api-key') || '').trim().slice(0, 256);
  if (!openrouter && !gemini) return null;
  return {
    ...(openrouter ? { openrouter } : {}),
    ...(gemini ? { gemini } : {}),
  };
}

export function getResolvedAiStatus(envSource = process.env) {
  return resolveAiConfig(envSource, { allowEmpty: true, logMissing: false });
}

export async function generateQuizWithAi({
  title,
  description,
  total_questions,
  level,
  type,
  category,
  language,
  files = [],
  userKeys = null,
}) {
  const { systemPrompt, prompt } = buildQuizGenerationPrompts({
    title,
    description,
    total_questions,
    level,
    type,
    category,
    language,
    hasFiles: files.length > 0,
  });

  const result = await runAiChain({
    systemPrompt,
    prompt,
    files,
    schema: quizOutputSchema,
    validateFn: (rawObj) => validateQuizPayload(rawObj, { expectedCount: total_questions }),
    userKeys,
  });

  return {
    quiz: result.data.quiz,
    meta: result.meta,
  };
}

export async function addQuestionsWithAi({
  description,
  total_questions,
  level,
  type,
  language,
  oldQuestions = [],
  userKeys = null,
}) {
  const { systemPrompt, prompt } = buildAddQuestionsPrompts({
    description,
    total_questions,
    level,
    type,
    language,
    oldQuestions,
  });

  const result = await runAiChain({
    systemPrompt,
    prompt,
    schema: quizOutputSchema,
    validateFn: (rawObj) => validateQuizPayload(rawObj, { expectedCount: total_questions }),
    userKeys,
  });

  return {
    questions: result.data.quiz.questions,
    meta: result.meta,
  };
}

export async function generateStudyCoachWithAi({
  quizTitle,
  language = 'English',
  wrongQuestions,
  userKeys = null,
}) {
  const { systemPrompt, prompt } = buildStudyCoachPrompts({
    quizTitle,
    language,
    wrongQuestions,
  });

  const result = await runAiChain({
    systemPrompt,
    prompt,
    schema: coachAnalysisSchema,
    validateFn: (rawObj) => coachAnalysisSchema.parse(rawObj),
    temperature: 0.3,
    userKeys,
  });

  return {
    analysis: result.data,
    meta: result.meta,
  };
}

export async function gradeSubjectiveWithAi({
  questionText,
  modelAnswer,
  rubric,
  studentAnswer,
  language = 'English',
  userKeys = null,
}) {
  const { systemPrompt, prompt } = buildSubjectiveGradingPrompts({
    questionText,
    modelAnswer,
    rubric,
    studentAnswer,
    language,
  });

  const result = await runAiChain({
    systemPrompt,
    prompt,
    schema: subjectiveGradeSchema,
    validateFn: (rawObj) => subjectiveGradeSchema.parse(rawObj),
    temperature: 0.2,
    userKeys,
  });

  return {
    grade: result.data,
    meta: result.meta,
  };
}

export async function pingAiChain(envSource = process.env) {
  const result = await runAiChain({
    systemPrompt: 'Respond ONLY with valid JSON: { "ok": true, "reply": "pong" }.',
    prompt: 'Ping test. Return {"ok": true, "reply": "pong"}.',
    schema: pingSchema,
    validateFn: (rawObj) => pingSchema.parse(rawObj),
    temperature: 0,
    maxOutputTokens: 256,
    envSource,
  });
  return result;
}
