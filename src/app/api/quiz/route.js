import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';
import ResponseModel from '@/models/response';
import { getSessionUser, requireSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { quizGenerateInputSchema } from '@/lib/validation';
import { extractUserAiKeys, generateQuizWithAi, prepareUploadedFiles } from '@/lib/ai';
import { processQuizContexts } from '@/lib/contextProcessor';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

export const maxDuration = 60;

export async function POST(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    const ip = getClientIp(req);

    const [burstRl, dailyQuota] = await Promise.all([
      checkRateLimit({ key: `ai-quiz-burst:${sessionUser.id}:${ip}`, limit: 6, windowSec: 60 }),
      checkRateLimit({ key: `ai-daily:${sessionUser.id}`, limit: 25, windowSec: 86400 }),
    ]);

    if (!burstRl.allowed) {
      return apiError('Too many quiz generation requests. Please wait a minute.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }
    if (!dailyQuota.allowed) {
      return apiError('Daily AI generation quota (25/day) reached. Please try again tomorrow.', {
        status: 429,
        code: 'DAILY_QUOTA_EXCEEDED',
      });
    }

    const formData = await req.formData();
    const rawTypes = formData.getAll('type[]').filter(Boolean);
    const rawDuration = formData.get('duration');
    const rawPassing = formData.get('passing_score');

    const input = quizGenerateInputSchema.parse({
      title: formData.get('title') ?? '',
      description: formData.get('description') ?? '',
      total_questions: formData.get('total_questions'),
      visibility: formData.get('visibility') || 'public',
      level: formData.get('level') || 'Medium',
      type: rawTypes.length > 0 ? rawTypes : ['single_correct'],
      category: formData.get('category') || '',
      duration: rawDuration !== null && rawDuration !== '' ? Number(rawDuration) : null,
      passing_score: rawPassing !== null && rawPassing !== '' ? Number(rawPassing) : null,
      language: formData.get('language') || 'English',
      shuffle_question: formData.get('shuffle_question') === 'true',
      shuffle_option: formData.get('shuffle_option') === 'true',
      theme: formData.get('theme') || 'quizai',
    });

    const rawFiles = formData.getAll('files[]');
    const uploadedFiles = await prepareUploadedFiles(rawFiles);

    let parsedContexts = [];
    const rawContextsJson = formData.get('contexts');
    if (typeof rawContextsJson === 'string' && rawContextsJson.trim()) {
      try {
        const arr = JSON.parse(rawContextsJson);
        if (Array.isArray(arr)) parsedContexts = arr.slice(0, 12);
      } catch {
        return apiError('Invalid contexts payload.', { status: 400, code: 'INVALID_CONTEXTS' });
      }
    }

    const { combinedContextText, mediaFiles } = await processQuizContexts({
      contexts: parsedContexts,
      uploadedFiles,
    });

    const combinedDescription = [input.description, combinedContextText]
      .filter((s) => s && s.trim())
      .join('\n\n');

    if (combinedDescription.length < 3 && mediaFiles.length === 0) {
      return apiError('Please describe the topic or add at least one context source.', {
        status: 400,
        code: 'MISSING_CONTEXT',
      });
    }

    const userKeys = extractUserAiKeys(req);

    const { quiz: generatedQuiz, meta } = await generateQuizWithAi({
      ...input,
      description: combinedDescription.slice(0, 24000),
      files: mediaFiles,
      userKeys,
    });

    await connectDb();
    const savedQuiz = await Quiz.create({
      userid: sessionUser.id,
      title: input.title || generatedQuiz.meta.title,
      category: input.category || generatedQuiz.meta.category || 'general_knowledge',
      description: (
        generatedQuiz.meta.description ||
        input.description ||
        'Generated from attached study context'
      ).slice(0, 5000),
      total_questions: generatedQuiz.questions.length,
      visibility: input.visibility,
      level: input.level,
      type: [...new Set(generatedQuiz.questions.map((q) => q.question_type))],
      duration: input.duration,
      passing_score: input.passing_score,
      language: input.language,
      shuffle_question: input.shuffle_question,
      shuffle_option: input.shuffle_option,
      theme: input.theme,
      aiMeta: {
        provider: meta.provider,
        model: meta.model,
        attempts: meta.attempts.length,
      },
      questions: generatedQuiz.questions,
    });

    return apiSuccess(
      {
        data: {
          quizId: savedQuiz._id.toString(),
          aiMeta: savedQuiz.aiMeta,
        },
      },
      { message: 'Quiz generated and saved successfully', status: 201 }
    );
  } catch (error) {
    return handleApiError(error, logger);
  }
}

export async function GET(req) {
  try {
    await connectDb();
    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    const filter = url.searchParams.get('filter');

    if (!id) {
      return apiError('Quiz ID is required', { status: 400, code: 'MISSING_ID' });
    }
    if (!mongoose.isValidObjectId(id)) {
      return apiError('Invalid Quiz ID', { status: 400, code: 'INVALID_ID' });
    }

    const sessionUser = await getSessionUser();
    const loggedIn = Boolean(sessionUser);

    // First fetch quiz with userid to enforce authorization before deciding what fields to return
    const quizRaw = await Quiz.findById(id).lean();
    if (!quizRaw) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }

    const isOwner = Boolean(sessionUser && String(quizRaw.userid) === sessionUser.id);
    if (quizRaw.visibility !== 'public' && !isOwner) {
      return apiError('This quiz is private', { status: 403, code: 'FORBIDDEN' });
    }

    // Never expose correct_answers or reason to non-owners or during view mode
    let quiz = quizRaw;
    if (filter === 'view' || !isOwner) {
      quiz = {
        ...quizRaw,
        questions: (quizRaw.questions || []).map(
          ({ correct_answers: _ca, reason: _r, rubric: _rb, ...rest }) => rest
        ),
      };
    }

    return apiSuccess({ quiz, loggedIn, isOwner }, { message: 'Quiz fetched' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}

export async function DELETE(req) {
  const csrfBlocked = verifyCsrfOrigin(req);
  if (csrfBlocked) return csrfBlocked;

  try {
    const sessionUser = await requireSessionUser();
    await connectDb();

    const url = new URL(req.url);
    const id = url.searchParams.get('id');

    if (!id) {
      return apiError('Quiz ID is required', { status: 400, code: 'MISSING_ID' });
    }
    if (!mongoose.isValidObjectId(id)) {
      return apiError('Invalid quiz ID', { status: 400, code: 'INVALID_ID' });
    }

    const quiz = await Quiz.findById(id).select('_id userid').lean();
    if (!quiz) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }

    if (String(quiz.userid) !== sessionUser.id) {
      return apiError('You do not have permission to delete this quiz', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    await Promise.all([
      Quiz.deleteOne({ _id: id }),
      ResponseModel.deleteMany({ quizid: id }),
    ]);

    return apiSuccess({}, { message: 'Quiz deleted successfully' });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
