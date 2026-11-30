import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import User from '@/models/user';
import Quiz from '@/models/quiz';
import ResponseModel from '@/models/response';
import Flashcard from '@/models/flashcard';
import LiveRoom from '@/models/liveRoom';
import Otp from '@/models/otp';
import { clearRateLimitStore } from '@/lib/rateLimit';

let currentAuthUser = null;

vi.mock('@/auth', () => ({
  auth: vi.fn(async () => (currentAuthUser ? { user: currentAuthUser } : null)),
  signIn: vi.fn(),
  signOut: vi.fn(),
  handlers: { GET: vi.fn(), POST: vi.fn() },
}));

vi.mock('@/lib/ai', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    generateQuizWithAi: vi.fn(async ({ total_questions = 2 }) => ({
      quiz: {
        meta: { title: 'Mocked AI Quiz', category: 'science', description: 'Generated in test' },
        questions: Array.from({ length: total_questions }).map((_, i) => ({
          question_type: 'single_correct',
          question_text: `Mock Question ${i + 1}?`,
          options: [
            { id: 1, text: 'Correct Option' },
            { id: 2, text: 'Distractor' },
          ],
          correct_answers: [1],
          reason: 'Option 1 is correct.',
          topic: 'Physics',
        })),
      },
      meta: { provider: 'openrouter', model: 'mock-free:free', attemptIndex: 0, attempts: [{ status: 'success' }] },
    })),
    gradeSubjectiveWithAi: vi.fn(async () => ({
      grade: {
        score: 8,
        strengths: ['Clear core concept'],
        missingPoints: ['Mention ATP'],
        improvedAnswer: 'Chloroplasts convert sunlight into chemical energy (ATP).',
      },
      meta: { provider: 'openrouter', model: 'mock-free:free' },
    })),
    generateStudyCoachWithAi: vi.fn(async () => ({
      analysis: {
        summary: 'Focus on Physics fundamentals.',
        weakTopics: ['Physics'],
        explanations: [
          {
            questionId: 'q1',
            questionText: 'Mock Question 1?',
            topic: 'Physics',
            explanation: 'Review Newton laws.',
            tip: 'Draw free body diagrams.',
          },
        ],
      },
      meta: { provider: 'openrouter', model: 'mock-free:free' },
    })),
  };
});

import { POST as registerPost } from '@/app/api/register/route';
import { POST as verifyEmailPost } from '@/app/api/auth/verify-email/route';
import { POST as resetOtpPost } from '@/app/api/send-reset-otp/route';
import { POST as passwordActionPost } from '@/app/api/password/[action]/route';
import { GET as quizGet, DELETE as quizDelete } from '@/app/api/quiz/route';
import { GET as quizAllGet } from '@/app/api/quiz/all/route';
import { PUT as quizEditPut } from '@/app/api/quiz/edit/[id]/route';
import { GET as updatedAnswersGet } from '@/app/api/quiz/getUpdatedAnswers/route';
import { GET as searchGet } from '@/app/api/quiz/search/route';
import { POST as responsePost, GET as responseGet } from '@/app/api/quiz/response/route';
import { GET as responseAllGet } from '@/app/api/quiz/response/all/route';
import { PATCH as gradePatch } from '@/app/api/quiz/response/[id]/grade/route';
import { POST as coachPost } from '@/app/api/quiz/response/[id]/coach/route';
import { POST as revisionPost } from '@/app/api/quiz/revision/route';
import { POST as createRoomPost } from '@/app/api/rooms/route';
import { GET as roomGet, PATCH as roomPatch } from '@/app/api/rooms/[code]/route';
import { POST as roomJoinPost } from '@/app/api/rooms/[code]/join/route';
import { POST as roomAnswerPost } from '@/app/api/rooms/[code]/answer/route';
import { GET as flashcardsGet } from '@/app/api/flashcards/route';
import { POST as flashcardReviewPost } from '@/app/api/flashcards/[id]/review/route';
import { GET as analyticsGet } from '@/app/api/quiz/[id]/analytics/route';
import { GET as exportGet } from '@/app/api/quiz/[id]/export/route';
import { GET as publicProfileGet } from '@/app/api/user/public/[id]/route';
import { GET as healthGet } from '@/app/api/health/route';

let mongod;

function jsonReq(url, method, body) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.NODE_ENV = 'test';
  await mongoose.connect(process.env.MONGODB_URI);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

beforeEach(async () => {
  currentAuthUser = null;
  clearRateLimitStore();
  await Promise.all([
    User.deleteMany({}),
    Quiz.deleteMany({}),
    ResponseModel.deleteMany({}),
    Flashcard.deleteMany({}),
    LiveRoom.deleteMany({}),
    Otp.deleteMany({}),
  ]);
});

describe('API Integration Tests', () => {
  it('handles register -> email verification -> password reset with single-use hashed tokens', async () => {
    const weakRes = await registerPost(
      jsonReq('http://localhost/api/register', 'POST', {
        name: 'Alice',
        email: 'alice@example.store',
        password: 'password123',
      })
    );
    expect(weakRes.status).toBe(400);

    const regRes = await registerPost(
      jsonReq('http://localhost/api/register', 'POST', {
        name: 'Alice',
        email: 'alice@example.store',
        password: 'StrongPassword!99',
      })
    );
    expect(regRes.status).toBe(201);
    const regData = await regRes.json();
    expect(regData.devVerificationToken).toBeTruthy();

    const verifyRes = await verifyEmailPost(
      jsonReq('http://localhost/api/auth/verify-email', 'POST', {
        email: 'alice@example.store',
        token: regData.devVerificationToken,
      })
    );
    const verifyData = await verifyRes.json();
    expect(verifyRes.status, JSON.stringify(verifyData)).toBe(200);

    // Token cannot be reused
    const reuseRes = await verifyEmailPost(
      jsonReq('http://localhost/api/auth/verify-email', 'POST', {
        email: 'alice@example.store',
        token: regData.devVerificationToken,
      })
    );
    expect(reuseRes.status).toBe(400);

    // Password reset OTP flow
    const otpReq = await resetOtpPost(
      jsonReq('http://localhost/api/send-reset-otp', 'POST', {
        email: 'alice@example.store',
      })
    );
    const otpData = await otpReq.json();
    expect(otpReq.status).toBe(200);
    expect(otpData.devOtp).toHaveLength(6);

    const resetRes = await passwordActionPost(
      jsonReq('http://localhost/api/password/reset', 'POST', {
        email: 'alice@example.store',
        otp: otpData.devOtp,
        newPassword: 'UpdatedPassword!42',
      }),
      { params: Promise.resolve({ action: 'reset' }) }
    );
    expect(resetRes.status).toBe(200);

    // OTP cannot be reused
    const reuseOtpRes = await passwordActionPost(
      jsonReq('http://localhost/api/password/reset', 'POST', {
        email: 'alice@example.store',
        otp: otpData.devOtp,
        newPassword: 'UpdatedPassword!43',
      }),
      { params: Promise.resolve({ action: 'reset' }) }
    );
    expect(reuseOtpRes.status).toBe(400);
  });

  it('enforces 401 and 403 authorization boundaries across quizzes and responses (IDOR prevention)', async () => {
    const userA = await User.create({ name: 'User A', email: 'a@test.com', emailVerified: new Date() });
    const userB = await User.create({ name: 'User B', email: 'b@test.com', emailVerified: new Date() });

    const privateQuiz = await Quiz.create({
      userid: userA._id,
      visibility: 'private',
      title: 'Secret Exam',
      description: 'Private description',
      type: ['single_correct'],
      level: 'Hard',
      language: 'English',
      total_questions: 1,
      shuffle_question: false,
      shuffle_option: false,
      theme: 'quizai',
      questions: [
        {
          question_type: 'single_correct',
          question_text: 'Secret Q?',
          options: [
            { id: 1, text: 'Yes' },
            { id: 2, text: 'No' },
          ],
          correct_answers: [1],
          reason: 'Because.',
        },
      ],
    });

    // Unauthenticated gets 401 on /api/quiz/all
    const unauthAll = await quizAllGet(new Request('http://localhost/api/quiz/all'));
    expect(unauthAll.status).toBe(401);

    // User B cannot view, edit, delete, fetch answers, or submit to User A's private quiz
    currentAuthUser = { id: String(userB._id), name: 'User B', email: 'b@test.com' };

    expect((await quizGet(new Request(`http://localhost/api/quiz?id=${privateQuiz._id}`))).status).toBe(403);
    expect((await quizDelete(new Request(`http://localhost/api/quiz?id=${privateQuiz._id}`, { method: 'DELETE' }))).status).toBe(403);
    expect(
      (
        await updatedAnswersGet(
          new Request(`http://localhost/api/quiz/getUpdatedAnswers?quizId=${privateQuiz._id}`)
        )
      ).status
    ).toBe(403);
    expect(
      (
        await quizEditPut(
          jsonReq(`http://localhost/api/quiz/edit/${privateQuiz._id}`, 'PUT', {
            title: 'Hijacked',
            description: 'Hijacked',
            visibility: 'public',
            level: 'Easy',
            language: 'English',
            shuffle_question: false,
            shuffle_option: false,
            theme: 'quizai',
            questions: privateQuiz.questions,
          }),
          { params: Promise.resolve({ id: String(privateQuiz._id) }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await responsePost(
          jsonReq('http://localhost/api/quiz/response', 'POST', {
            quizid: String(privateQuiz._id),
            selectedAnswers: {},
            timeTaken: 10,
          })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await responseAllGet(
          new Request(`http://localhost/api/quiz/response/all?filter=quizid&id=${privateQuiz._id}`)
        )
      ).status
    ).toBe(403);
    expect(
      (
        await analyticsGet(new Request(`http://localhost/api/quiz/${privateQuiz._id}/analytics`), {
          params: Promise.resolve({ id: String(privateQuiz._id) }),
        })
      ).status
    ).toBe(403);

    // Public profile never leaks user email
    currentAuthUser = null;
    const pubRes = await publicProfileGet(new Request(`http://localhost/api/user/public/${userA._id}`), {
      params: Promise.resolve({ id: String(userA._id) }),
    });
    const pubData = await pubRes.json();
    expect(pubRes.status).toBe(200);
    expect(pubData.data.user.email).toBeUndefined();
  });

  it('supports quiz search without ReDoS, submission, AI subjective grading, teacher override, coach, revision, flashcards, analytics, and CSV export', async () => {
    const teacher = await User.create({ name: 'Teacher', email: 't@test.com', emailVerified: new Date() });
    const student = await User.create({ name: 'Student', email: 's@test.com', emailVerified: new Date() });

    const quiz = await Quiz.create({
      userid: teacher._id,
      visibility: 'public',
      title: 'Biology 101 (Cells)',
      description: 'Cell biology basics',
      type: ['single_correct', 'subjective'],
      level: 'Medium',
      category: 'science',
      language: 'English',
      total_questions: 2,
      shuffle_question: false,
      shuffle_option: false,
      theme: 'quizai',
      questions: [
        {
          question_type: 'single_correct',
          question_text: 'Powerhouse of the cell?',
          options: [
            { id: 1, text: 'Mitochondria' },
            { id: 2, text: 'Ribosome' },
          ],
          correct_answers: [1],
          reason: 'Mitochondria generate ATP.',
          topic: 'Organelles',
        },
        {
          question_type: 'subjective',
          question_text: 'Explain photosynthesis.',
          options: [],
          correct_answers: ['Plants convert light energy into glucose using chlorophyll.'],
          topic: 'Photosynthesis',
        },
      ],
    });

    // Safe regex search with metacharacters
    const searchRes = await searchGet(
      new Request('http://localhost/api/quiz/search?term=' + encodeURIComponent('(Cells)'))
    );
    const searchData = await searchRes.json();
    expect(searchRes.status, JSON.stringify(searchData)).toBe(200);
    expect(searchData.quizzes.length).toBe(1);

    // Student submits: gets Q1 wrong, Q2 graded 8/10 by AI
    currentAuthUser = { id: String(student._id), name: 'Student', email: 's@test.com' };
    const subRes = await responsePost(
      jsonReq('http://localhost/api/quiz/response', 'POST', {
        quizid: String(quiz._id),
        selectedAnswers: {
          [String(quiz.questions[0]._id)]: [2], // wrong
          [String(quiz.questions[1]._id)]: ['Plants use sunlight and chlorophyll to make sugar.'],
        },
        timeTaken: 45,
      })
    );
    expect(subRes.status).toBe(201);
    const subData = await subRes.json();
    const responseId = subData.data.responseId;
    expect(subData.data.rewards.xpEarned).toBeGreaterThan(0);
    expect(subData.data.rewards.flashcardsCreated).toBe(1);

    // Student views response + triggers Study Coach + generates Revision Quiz
    const viewResp = await responseGet(new Request(`http://localhost/api/quiz/response?id=${responseId}`));
    expect(viewResp.status).toBe(200);
    const viewData = await viewResp.json();
    const subjQId = String(viewData.questions[1]._id);
    expect(viewData.questions[1].aiScore).toBe(8);

    const coachRes = await coachPost(
      jsonReq(`http://localhost/api/quiz/response/${responseId}/coach`, 'POST'),
      { params: Promise.resolve({ id: responseId }) }
    );
    expect(coachRes.status).toBe(200);

    const revRes = await revisionPost(
      jsonReq('http://localhost/api/quiz/revision', 'POST', { responseId, total_questions: 3 })
    );
    expect(revRes.status).toBe(201);

    // Student reviews SM-2 flashcard
    const fcRes = await flashcardsGet(new Request('http://localhost/api/flashcards?due=true'));
    const fcData = await fcRes.json();
    expect(fcData.cards.length).toBe(1);
    const reviewRes = await flashcardReviewPost(
      jsonReq(`http://localhost/api/flashcards/${fcData.cards[0]._id}/review`, 'POST', { quality: 4 }),
      { params: Promise.resolve({ id: String(fcData.cards[0]._id) }) }
    );
    expect(reviewRes.status).toBe(200);

    // Teacher overrides subjective score + views analytics + exports CSV
    currentAuthUser = { id: String(teacher._id), name: 'Teacher', email: 't@test.com' };
    const overrideRes = await gradePatch(
      jsonReq(`http://localhost/api/quiz/response/${responseId}/grade`, 'PATCH', {
        questionId: subjQId,
        teacherScore: 10,
      }),
      { params: Promise.resolve({ id: responseId }) }
    );
    expect(overrideRes.status).toBe(200);
    const overrideData = await overrideRes.json();
    expect(overrideData.question.finalScore).toBe(10);

    const anaRes = await analyticsGet(new Request(`http://localhost/api/quiz/${quiz._id}/analytics`), {
      params: Promise.resolve({ id: String(quiz._id) }),
    });
    expect(anaRes.status).toBe(200);
    const anaData = await anaRes.json();
    expect(anaData.analytics.totalAttempts).toBe(1);

    const csvRes = await exportGet(new Request(`http://localhost/api/quiz/${quiz._id}/export?format=csv`), {
      params: Promise.resolve({ id: String(quiz._id) }),
    });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('Participant,Score (%)');
    expect(csvText).toContain('Student');
  });

  it('runs a live quiz room end-to-end (host create, guest join, speed scoring, host advance)', async () => {
    const host = await User.create({ name: 'Host', email: 'h@test.com', emailVerified: new Date() });
    const quiz = await Quiz.create({
      userid: host._id,
      visibility: 'public',
      title: 'Live Trivia',
      description: 'Fast trivia',
      type: ['single_correct'],
      level: 'Easy',
      language: 'English',
      total_questions: 1,
      shuffle_question: false,
      shuffle_option: false,
      theme: 'quizai',
      questions: [
        {
          question_type: 'single_correct',
          question_text: '2 * 5 = ?',
          options: [
            { id: 1, text: '10' },
            { id: 2, text: '15' },
          ],
          correct_answers: [1],
        },
      ],
    });

    currentAuthUser = { id: String(host._id), name: 'Host', email: 'h@test.com' };
    const createRes = await createRoomPost(
      jsonReq('http://localhost/api/rooms', 'POST', { quizId: String(quiz._id), questionDurationSec: 20 })
    );
    expect(createRes.status).toBe(201);
    const { room } = await createRes.json();

    // Guest joins without an account
    currentAuthUser = null;
    const joinRes = await roomJoinPost(
      jsonReq(`http://localhost/api/rooms/${room.code}/join`, 'POST', { nickname: 'Speedy' }),
      { params: Promise.resolve({ code: room.code }) }
    );
    expect(joinRes.status).toBe(201);
    const { playerId } = await joinRes.json();

    // Guest cannot start the room
    const forbiddenStart = await roomPatch(
      jsonReq(`http://localhost/api/rooms/${room.code}`, 'PATCH', { action: 'start' }),
      { params: Promise.resolve({ code: room.code }) }
    );
    expect(forbiddenStart.status).toBe(401);

    // Host starts question
    currentAuthUser = { id: String(host._id), name: 'Host', email: 'h@test.com' };
    const startRes = await roomPatch(
      jsonReq(`http://localhost/api/rooms/${room.code}`, 'PATCH', { action: 'start' }),
      { params: Promise.resolve({ code: room.code }) }
    );
    expect(startRes.status).toBe(200);

    // Player answers correctly
    currentAuthUser = null;
    const ansRes = await roomAnswerPost(
      jsonReq(`http://localhost/api/rooms/${room.code}/answer`, 'POST', {
        playerId,
        questionIndex: 0,
        selected: [1],
      }),
      { params: Promise.resolve({ code: room.code }) }
    );
    expect(ansRes.status).toBe(200);
    const ansData = await ansRes.json();
    expect(ansData.isCorrect).toBe(true);
    expect(ansData.pointsAwarded).toBeGreaterThanOrEqual(500);

    // Room snapshot hides correct_answers from player while question is open
    const snapRes = await roomGet(
      new Request(`http://localhost/api/rooms/${room.code}?playerId=${playerId}`),
      { params: Promise.resolve({ code: room.code }) }
    );
    const snapData = await snapRes.json();
    expect(snapData.room.currentQuestion.correct_answers).toBeUndefined();

    // Health endpoint check
    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
  });
});
