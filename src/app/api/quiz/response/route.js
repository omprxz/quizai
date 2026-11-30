import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import ResponseModel from '@/models/response';
import Quiz from '@/models/quiz';
import User from '@/models/user';
import { getSessionUser } from '@/lib/authSession';
import { apiError, apiSuccess, handleApiError } from '@/lib/errors';
import { responseSubmitSchema } from '@/lib/validation';
import { jaroWinklerDistance } from '@/lib/similarity';
import { extractUserAiKeys, gradeSubjectiveWithAi } from '@/lib/ai';
import { recordQuizCompletionRewards } from '@/lib/gamification';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/csrf';
import logger from '@/lib/logger';

async function evaluateSubjectiveAnswer(question, studentText, language, userKeys = null) {
  const modelAnswer = String(question.correct_answers?.[0] || '');
  try {
    const { grade } = await gradeSubjectiveWithAi({
      questionText: question.question_text,
      modelAnswer,
      rubric: question.rubric || '',
      studentAnswer: studentText,
      language: language || 'English',
      userKeys,
    });
    const score = Math.max(0, Math.min(10, Number(grade.score ?? 0)));
    return {
      result: score >= 7 ? 'correct' : score >= 4 ? 'partial' : 'wrong',
      aiScore: score,
      finalScore: score,
      strengths: grade.strengths || [],
      missingPoints: grade.missingPoints || [],
      improvedAnswer: grade.improvedAnswer || modelAnswer,
      gradedBy: 'ai',
      fractionEarned: score / 10,
    };
  } catch {
    const sim = jaroWinklerDistance(studentText, modelAnswer);
    const score = Number((sim * 10).toFixed(1));
    return {
      result: sim > 0.7 ? 'correct' : sim >= 0.45 ? 'partial' : 'wrong',
      aiScore: score,
      finalScore: score,
      strengths: sim > 0.7 ? ['Matches key terminology from the model answer.'] : [],
      missingPoints:
        sim <= 0.7 ? ['Compare your response closely with the model answer below.'] : [],
      improvedAnswer: modelAnswer,
      gradedBy: 'similarity',
      fractionEarned: sim > 0.7 ? 1 : sim >= 0.45 ? 0.5 : 0,
    };
  }
}

export async function POST(request) {
  const csrfBlocked = verifyCsrfOrigin(request);
  if (csrfBlocked) return csrfBlocked;

  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit({ key: `submit-resp:${ip}`, limit: 30, windowSec: 60 });
    if (!rl.allowed) {
      return apiError('Too many quiz submissions. Please wait a moment.', {
        status: 429,
        code: 'RATE_LIMITED',
      });
    }

    await connectDb();
    const sessionUser = await getSessionUser();
    const body = await request.json();
    const parsed = responseSubmitSchema.parse(body);

    const userid = sessionUser?.id || null;
    const displayName = (parsed.username || sessionUser?.name || '').trim();

    if (!userid && !displayName) {
      return apiError('Please enter your name or sign in before submitting.', {
        status: 400,
        code: 'NAME_REQUIRED',
      });
    }

    const quizDetails = await Quiz.findById(parsed.quizid).lean();
    if (!quizDetails) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }

    const isOwner = Boolean(userid && String(quizDetails.userid) === userid);
    if (quizDetails.visibility !== 'public' && !isOwner) {
      return apiError('This quiz is private and cannot accept public submissions.', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    const questions = quizDetails.questions || [];
    const totalQuestions = questions.length || 1;
    let totalCorrect = 0;
    let totalWrong = 0;
    let notAttempted = 0;
    let earnedPoints = 0;

    const userKeys = extractUserAiKeys(request);
    const evaluatedQuestions = [];

    for (const q of questions) {
      const qId = String(q._id);
      const userAnswers = parsed.selectedAnswers[qId] || [];
      const timeSpentSec = parsed.questionTimings?.[qId] ?? null;

      if (q.question_type === 'subjective') {
        const studentText = String(userAnswers?.[0] ?? '').trim();
        if (!studentText) {
          notAttempted++;
          evaluatedQuestions.push({
            ...q,
            selected_answers: [],
            result: 'skipped',
            timeSpentSec,
          });
        } else {
          const evalRes = await evaluateSubjectiveAnswer(q, studentText, quizDetails.language, userKeys);
          if (evalRes.result === 'correct') totalCorrect++;
          else totalWrong++;
          earnedPoints += evalRes.fractionEarned;

          evaluatedQuestions.push({
            ...q,
            selected_answers: [studentText],
            result: evalRes.result,
            aiScore: evalRes.aiScore,
            finalScore: evalRes.finalScore,
            strengths: evalRes.strengths,
            missingPoints: evalRes.missingPoints,
            improvedAnswer: evalRes.improvedAnswer,
            gradedBy: evalRes.gradedBy,
            timeSpentSec,
          });
        }
      } else {
        const correctAnswers = (q.correct_answers || []).map((a) => Number(a));
        const normalizedSelected = userAnswers.map((a) => Number(a));

        if (normalizedSelected.length === 0) {
          notAttempted++;
          evaluatedQuestions.push({
            ...q,
            selected_answers: [],
            result: 'skipped',
            timeSpentSec,
          });
        } else if (q.question_type === 'single_correct') {
          const isCorrect =
            correctAnswers.length === 1 && correctAnswers[0] === normalizedSelected[0];
          if (isCorrect) {
            totalCorrect++;
            earnedPoints += 1;
          } else {
            totalWrong++;
          }
          evaluatedQuestions.push({
            ...q,
            selected_answers: normalizedSelected,
            result: isCorrect ? 'correct' : 'wrong',
            timeSpentSec,
          });
        } else {
          const correctSet = new Set(correctAnswers);
          const userSet = new Set(normalizedSelected);
          const isCorrect =
            userSet.size === correctSet.size && [...userSet].every((ans) => correctSet.has(ans));
          if (isCorrect) {
            totalCorrect++;
            earnedPoints += 1;
          } else {
            totalWrong++;
          }
          evaluatedQuestions.push({
            ...q,
            selected_answers: normalizedSelected,
            result: isCorrect ? 'correct' : 'wrong',
            timeSpentSec,
          });
        }
      }
    }

    const percentageScored = Number(((earnedPoints / totalQuestions) * 100).toFixed(2));

    const savedResponse = await ResponseModel.create({
      userid,
      username: displayName || 'Anonymous',
      quizid: quizDetails._id,
      questions: evaluatedQuestions,
      correct: totalCorrect,
      wrong: totalWrong,
      notAttempted,
      total_questions: totalQuestions,
      passing_score: quizDetails.passing_score ?? null,
      percentage: percentageScored,
      timeTaken: parsed.timeTaken,
    });

    const rewards = userid
      ? await recordQuizCompletionRewards({
          userId: userid,
          quizId: quizDetails._id,
          correctCount: totalCorrect,
          percentage: percentageScored,
          evaluatedQuestions,
        })
      : null;

    return apiSuccess(
      {
        data: {
          totalCorrect,
          totalWrong,
          notAttempted,
          percentageScored,
          timeTaken: parsed.timeTaken,
          responseId: savedResponse._id.toString(),
          rewards,
        },
      },
      { message: 'Result evaluated', status: 201 }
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

    if (!id) {
      return apiError('Response ID is required', { status: 400, code: 'MISSING_ID' });
    }
    if (!mongoose.isValidObjectId(id)) {
      return apiError('Invalid Response ID', { status: 400, code: 'INVALID_ID' });
    }

    const responseDetails = await ResponseModel.findById(id).lean();
    if (!responseDetails) {
      return apiError('Response not found', { status: 404, code: 'NOT_FOUND' });
    }

    const quizDetails = await Quiz.findById(responseDetails.quizid)
      .select('_id userid title passing_score visibility language')
      .lean();

    const sessionUser = await getSessionUser();
    const isResponder = Boolean(
      sessionUser && responseDetails.userid && String(responseDetails.userid) === sessionUser.id
    );
    const isQuizOwner = Boolean(
      sessionUser && quizDetails && String(quizDetails.userid) === sessionUser.id
    );

    if (responseDetails.userid) {
      if (!sessionUser) {
        return apiError('Please sign in to view this result', {
          status: 401,
          code: 'UNAUTHORIZED',
        });
      }
      if (!isResponder && !isQuizOwner) {
        return apiError('You do not have permission to view this response', {
          status: 403,
          code: 'FORBIDDEN',
        });
      }
    } else if (quizDetails && quizDetails.visibility !== 'public' && !isQuizOwner) {
      return apiError('You do not have permission to view this private quiz response', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    // Compute rank efficiently
    const higherCount = await ResponseModel.countDocuments({
      quizid: responseDetails.quizid,
      $or: [
        { percentage: { $gt: responseDetails.percentage } },
        {
          percentage: responseDetails.percentage,
          timeTaken: { $lt: responseDetails.timeTaken },
        },
      ],
    });
    const totalCount = await ResponseModel.countDocuments({ quizid: responseDetails.quizid });

    let username = responseDetails.username || 'Anonymous';
    if (responseDetails.userid) {
      const userDoc = await User.findById(responseDetails.userid).select('name').lean();
      if (userDoc?.name) {
        username = userDoc.name;
      }
    }

    return apiSuccess({
      ...responseDetails,
      username,
      quizResponsesCount: totalCount,
      rank: higherCount + 1,
      quiz: Boolean(quizDetails),
      isQuizOwner,
      quizDetails: quizDetails
        ? {
            _id: quizDetails._id,
            title: quizDetails.title || 'Untitled Quiz',
            passing_score: quizDetails.passing_score ?? responseDetails.passing_score ?? null,
            language: quizDetails.language || 'English',
          }
        : {
            _id: responseDetails.quizid,
            title: 'Deleted Quiz',
            passing_score: responseDetails.passing_score ?? null,
            language: 'English',
          },
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
