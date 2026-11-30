import mongoose from 'mongoose';
import connectDb from '@/lib/db';
import Quiz from '@/models/quiz';
import ResponseModel from '@/models/response';
import User from '@/models/user';
import { requireSessionUser } from '@/lib/authSession';
import { apiError, handleApiError } from '@/lib/errors';
import logger from '@/lib/logger';

function escapeCsvCell(value) {
  let str = String(value ?? '');
  // Prevent formula injection in Excel / Sheets
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req, context) {
  try {
    const sessionUser = await requireSessionUser();
    await connectDb();
    const { id } = await context.params;

    if (!id || !mongoose.isValidObjectId(id)) {
      return apiError('Invalid Quiz ID', { status: 400, code: 'INVALID_ID' });
    }

    const quiz = await Quiz.findById(id).select('userid title passing_score').lean();
    if (!quiz) {
      return apiError('Quiz not found', { status: 404, code: 'NOT_FOUND' });
    }
    if (String(quiz.userid) !== sessionUser.id) {
      return apiError('Only the quiz creator can export responses', {
        status: 403,
        code: 'FORBIDDEN',
      });
    }

    const responses = await ResponseModel.find({ quizid: quiz._id })
      .sort({ createdAt: -1 })
      .select('userid username correct wrong notAttempted total_questions percentage passing_score timeTaken createdAt')
      .lean();

    const userIds = [...new Set(responses.map((r) => r.userid).filter(Boolean).map(String))];
    const users =
      userIds.length > 0 ? await User.find({ _id: { $in: userIds } }).select('name').lean() : [];
    const userMap = new Map(users.map((u) => [String(u._id), u.name]));

    const header = [
      'Participant',
      'Score (%)',
      'Status',
      'Correct',
      'Wrong',
      'Skipped',
      'Total Questions',
      'Time Taken (s)',
      'Submitted At',
    ].join(',');

    const rows = responses.map((r) => {
      const name = r.userid ? userMap.get(String(r.userid)) || r.username : r.username;
      const threshold = r.passing_score ?? quiz.passing_score ?? 50;
      const status = (r.percentage || 0) >= threshold ? 'Passed' : 'Failed';
      return [
        escapeCsvCell(name || 'Anonymous'),
        escapeCsvCell((r.percentage ?? 0).toFixed(2)),
        escapeCsvCell(status),
        escapeCsvCell(r.correct ?? 0),
        escapeCsvCell(r.wrong ?? 0),
        escapeCsvCell(r.notAttempted ?? 0),
        escapeCsvCell(r.total_questions ?? 0),
        escapeCsvCell(r.timeTaken ?? 0),
        escapeCsvCell(new Date(r.createdAt).toISOString()),
      ].join(',');
    });

    const csvContent = [header, ...rows].join('\r\n');
    const safeFilename = (quiz.title || 'quiz-results')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);

    return new Response(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeFilename || 'quiz'}-results.csv"`,
      },
    });
  } catch (error) {
    return handleApiError(error, logger);
  }
}
