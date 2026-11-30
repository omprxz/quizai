'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import confetti from 'canvas-confetti';
import {
  Clock,
  CheckCircle2,
  Maximize2,
  ListChecks,
  ChevronLeft,
  ChevronRight,
  Award,
  Play,
  Timer,
} from 'lucide-react';
import showToast from '@/components/showToast';
import { Modal, ScoreRing } from '@/components/ui';
import { getUserAiRequestHeaders } from '@/lib/browserCrypto';

function formatTime(totalSeconds) {
  const s = Math.max(0, Number(totalSeconds) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}

export default function TakeQuizPage() {
  const params = useParams();
  const quizid = params?.quizid;

  const [quiz, setQuiz] = useState(null);
  const [loggedIn, setLoggedIn] = useState(false);
  const [status, setStatus] = useState('loading');
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [username, setUsername] = useState('');
  const [focusMode, setFocusMode] = useState(true);
  const [currentIdx, setCurrentIdx] = useState(0);

  const [remainingSec, setRemainingSec] = useState(null);
  const [hasTimer, setHasTimer] = useState(false);
  const [timerStarted, setTimerStarted] = useState(false);
  const initialDurationRef = useRef(null);
  const startTimeRef = useRef(0);
  const questionEnterRef = useRef(0);
  const questionTimingsRef = useRef({});

  const [submitting, setSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [resultSummary, setResultSummary] = useState(null);

  useEffect(() => {
    if (!quizid) return;
    let active = true;
    const prevTheme = document.documentElement.getAttribute('data-theme') || 'quizai';

    fetch(`/api/quiz?filter=view&id=${encodeURIComponent(quizid)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Unable to load quiz');
        return data;
      })
      .then((data) => {
        if (!active) return;
        const loaded = { ...data.quiz };
        if (loaded.shuffle_question) {
          loaded.questions = [...loaded.questions].sort(() => Math.random() - 0.5);
        }
        if (loaded.shuffle_option) {
          loaded.questions = loaded.questions.map((q) =>
            q.options?.length ? { ...q, options: [...q.options].sort(() => Math.random() - 0.5) } : q
          );
        }
        setQuiz(loaded);
        setLoggedIn(Boolean(data.loggedIn));
        if (loaded.theme) {
          document.documentElement.setAttribute('data-theme', loaded.theme);
        }
        if (loaded.duration != null) {
          initialDurationRef.current = loaded.duration;
          setRemainingSec(loaded.duration);
          setHasTimer(true);
          setTimerStarted(false);
        } else {
          setTimerStarted(true);
          startTimeRef.current = Date.now();
          questionEnterRef.current = Date.now();
        }
        setStatus('ready');
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err.message || 'Failed to load quiz');
        setStatus('error');
      });

    return () => {
      active = false;
      document.documentElement.setAttribute('data-theme', prevTheme);
    };
  }, [quizid]);

  const recordQuestionTime = useCallback((questionObj) => {
    if (!questionObj?._id) return;
    const delta = Math.round((Date.now() - questionEnterRef.current) / 1000);
    const qKey = String(questionObj._id);
    questionTimingsRef.current[qKey] = (questionTimingsRef.current[qKey] || 0) + Math.max(0, delta);
    questionEnterRef.current = Date.now();
  }, []);

  const handleSubmit = useCallback(
    async (timedOut = false) => {
      if (submitting || isSubmitted || !quiz) return;
      if (!loggedIn && !username.trim()) {
        showToast.error('Please enter your name before submitting.');
        return;
      }

      if (focusMode && quiz.questions?.[currentIdx]) {
        recordQuestionTime(quiz.questions[currentIdx]);
      }

      const elapsed =
        timedOut && initialDurationRef.current != null
          ? initialDurationRef.current
          : Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));

      setSubmitting(true);
      try {
        const aiHeaders = await getUserAiRequestHeaders();
        const res = await fetch('/api/quiz/response', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...aiHeaders },
          body: JSON.stringify({
            quizid: quiz._id,
            username: username.trim() || undefined,
            selectedAnswers,
            timeTaken: elapsed,
            questionTimings: questionTimingsRef.current,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast.error(data.message || 'Submission failed');
          return;
        }

        setIsSubmitted(true);
        setResultSummary(data.data);
        showToast.success('Quiz submitted!');

        const passThreshold = quiz.passing_score ?? 50;
        if ((data.data?.percentageScored ?? 0) >= passThreshold) {
          confetti({ particleCount: 70, spread: 60, origin: { y: 0.7 } });
        }
      } catch {
        showToast.error('Network error while submitting quiz');
      } finally {
        setSubmitting(false);
      }
    },
    [submitting, isSubmitted, quiz, loggedIn, username, focusMode, currentIdx, selectedAnswers, recordQuestionTime]
  );

  // Countdown interval without thrashing on every tick
  useEffect(() => {
    if (status !== 'ready' || !hasTimer || !timerStarted || isSubmitted) return;

    const timer = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(timer);
          setTimeout(() => handleSubmit(true), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [status, hasTimer, timerStarted, isSubmitted, handleSubmit]);

  const handleSelectOption = useCallback((questionId, optionId, isSingle) => {
    if (isSubmitted) return;
    setSelectedAnswers((prev) => {
      if (isSingle) return { ...prev, [questionId]: [optionId] };
      const curr = prev[questionId] || [];
      const next = curr.includes(optionId) ? curr.filter((id) => id !== optionId) : [...curr, optionId];
      return { ...prev, [questionId]: next };
    });
  }, [isSubmitted]);

  const handleSubjectiveChange = (questionId, text) => {
    if (isSubmitted) return;
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: [text] }));
  };

  // Keyboard shortcuts in focus mode
  useEffect(() => {
    if (status !== 'ready' || !timerStarted || !focusMode || isSubmitted || !quiz?.questions?.length) return;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;

      const q = quiz.questions[currentIdx];
      if (!q) return;

      if (e.key === 'ArrowRight' && currentIdx < quiz.questions.length - 1) {
        recordQuestionTime(q);
        setCurrentIdx((i) => i + 1);
      } else if (e.key === 'ArrowLeft' && currentIdx > 0) {
        recordQuestionTime(q);
        setCurrentIdx((i) => i - 1);
      } else if (/^[1-6]$/.test(e.key) && q.question_type !== 'subjective') {
        const opt = q.options?.[Number(e.key) - 1];
        if (opt) {
          handleSelectOption(String(q._id), opt.id, q.question_type === 'single_correct');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, timerStarted, focusMode, isSubmitted, quiz, currentIdx, recordQuestionTime, handleSelectOption]);

  if (status === 'loading') {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <span className="loading loading-spinner loading-lg text-primary" />
        <p className="text-sm text-base-content/70">Loading quiz...</p>
      </div>
    );
  }

  if (status === 'error' || !quiz) {
    return (
      <main className="min-h-[60vh] flex flex-col items-center justify-center px-4 gap-4 text-center">
        <div className="alert alert-error max-w-md" role="alert">
          <span>{errorMsg || 'Quiz unavailable'}</span>
        </div>
        <Link href="/dashboard" className="btn btn-outline btn-sm">
          Back to Dashboard
        </Link>
      </main>
    );
  }

  const questions = quiz.questions || [];
  const answeredCount = questions.filter((q) => {
    const val = selectedAnswers[String(q._id)];
    return Array.isArray(val) && val.length > 0 && String(val[0]).trim() !== '';
  }).length;
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  const visibleQuestions = focusMode ? [questions[currentIdx]].filter(Boolean) : questions;

  const handleStartTimedQuiz = () => {
    startTimeRef.current = Date.now();
    questionEnterRef.current = Date.now();
    setTimerStarted(true);
  };

  if (hasTimer && !timerStarted) {
    return (
      <main className="relative min-h-[calc(100vh-4rem)] overflow-hidden flex items-center justify-center px-4 py-10 bg-base-200/40">
        {/* Crisp decorative SVG background graphics (unblurred) */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full text-primary/15"
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <defs>
            <pattern id="quiz-dot-grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.5" fill="currentColor" opacity="0.45" />
            </pattern>
          </defs>
          <rect width="1200" height="800" fill="url(#quiz-dot-grid)" />

          {/* Floating geometric rings & arcs */}
          <circle cx="150" cy="140" r="95" stroke="currentColor" strokeWidth="2" strokeDasharray="8 8" />
          <circle cx="150" cy="140" r="54" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
          <circle cx="1040" cy="650" r="120" stroke="currentColor" strokeWidth="2" strokeDasharray="10 10" />
          <circle cx="1040" cy="650" r="72" fill="currentColor" opacity="0.08" />

          {/* Abstract waves */}
          <path
            d="M-40 620 C 180 540, 340 700, 560 620 C 780 540, 960 690, 1240 590"
            stroke="currentColor"
            strokeWidth="2.5"
            opacity="0.55"
          />
          <path
            d="M-40 190 C 200 120, 400 260, 640 175 C 860 100, 1020 220, 1240 150"
            stroke="currentColor"
            strokeWidth="2"
            opacity="0.4"
          />

          {/* Polygons & sparkles */}
          <polygon
            points="980,110 1025,140 1010,192 952,192 936,140"
            stroke="currentColor"
            strokeWidth="2"
            opacity="0.65"
          />
          <rect
            x="170"
            y="530"
            width="64"
            height="64"
            rx="14"
            transform="rotate(18 202 562)"
            stroke="currentColor"
            strokeWidth="2"
            opacity="0.65"
          />
          <path
            d="M330 220 L338 242 L360 250 L338 258 L330 280 L322 258 L300 250 L322 242 Z"
            fill="currentColor"
            opacity="0.45"
          />
          <path
            d="M880 430 L886 446 L902 452 L886 458 L880 474 L874 458 L858 452 L874 446 Z"
            fill="currentColor"
            opacity="0.45"
          />
        </svg>

        {/* Custom Smooth Section Confirmation Modal (no background blur) */}
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/35 px-4 transition-opacity duration-300"
          role="dialog"
          aria-modal="true"
          aria-labelledby="timed-quiz-confirm-title"
        >
          <section className="w-full max-w-md rounded-3xl bg-base-100 border border-base-300 shadow-2xl p-6 sm:p-7 space-y-5 animate-[fadeIn_220ms_ease-out]">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <Timer className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <span className="badge badge-primary badge-outline badge-xs font-semibold uppercase tracking-wider">
                  Timed Quiz
                </span>
                <h1 id="timed-quiz-confirm-title" className="text-xl font-bold truncate mt-0.5">
                  {quiz.title || 'Ready to begin?'}
                </h1>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 bg-base-200/80 border border-base-300 rounded-2xl p-3.5 text-center">
              <div>
                <p className="text-[11px] text-base-content/65">Time Limit</p>
                <p className="font-bold text-sm text-primary font-mono mt-0.5">
                  {formatTime(remainingSec)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-base-content/65">Questions</p>
                <p className="font-bold text-sm mt-0.5">{questions.length}</p>
              </div>
              <div>
                <p className="text-[11px] text-base-content/65">Difficulty</p>
                <p className="font-bold text-sm mt-0.5">{quiz.level || 'Medium'}</p>
              </div>
            </div>

            <div className="rounded-2xl bg-warning/10 border border-warning/30 px-4 py-3 text-xs text-base-content/85 space-y-1">
              <p className="font-semibold text-warning-content">Before you start:</p>
              <ul className="list-disc list-inside space-y-0.5 text-base-content/75">
                <li>Questions and options stay hidden until you click Start.</li>
                <li>The countdown timer starts immediately once you confirm.</li>
                <li>Your answers will auto-submit when the timer reaches zero.</li>
              </ul>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <Link href="/dashboard" className="btn btn-ghost btn-sm sm:btn-md">
                Go Back
              </Link>
              <button
                type="button"
                onClick={handleStartTimedQuiz}
                className="btn btn-primary btn-sm sm:btn-md gap-2 shadow-sm"
              >
                <Play className="h-4 w-4" /> Start Timed Quiz
              </button>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      {/* Header & Progress */}
      <div className="card bg-base-100 border border-base-300 rounded-2xl p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{quiz.title || 'Quiz'}</h1>
            <p className="text-xs text-base-content/70 mt-1">
              {quiz.level} &bull; {quiz.language} &bull; {questions.length} questions
            </p>
          </div>
          <div className="flex items-center gap-2">
            {remainingSec !== null && (
              <span
                className={`badge badge-lg gap-1.5 font-mono ${
                  remainingSec <= 30 ? 'badge-error' : 'badge-accent'
                }`}
              >
                <Clock className="h-4 w-4" /> {formatTime(remainingSec)}
              </span>
            )}
            <button
              type="button"
              onClick={() => setFocusMode((prev) => !prev)}
              className="btn btn-ghost btn-xs gap-1"
              title="Switch between one-question focus mode and full list"
            >
              {focusMode ? <ListChecks className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              {focusMode ? 'Show All' : 'Focus Mode'}
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs text-base-content/70">
            <span>
              Answered {answeredCount} of {questions.length}
            </span>
            <span>{progressPct}%</span>
          </div>
          <progress
            className="progress progress-primary w-full"
            value={answeredCount}
            max={Math.max(1, questions.length)}
            aria-label="Quiz completion progress"
          />
        </div>

        {!loggedIn && (
          <div className="form-control pt-1">
            <label htmlFor="guest-name" className="label py-1">
              <span className="label-text text-xs font-medium">Your Name (for score report) *</span>
            </label>
            <input
              id="guest-name"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your name"
              disabled={isSubmitted}
              className="input input-bordered input-sm max-w-xs"
            />
          </div>
        )}
      </div>

      {/* Question Cards */}
      <div className="space-y-4">
        {visibleQuestions.map((q) => {
          const globalIndex = questions.findIndex((item) => item._id === q._id);
          const qId = String(q._id);
          const currentSelected = selectedAnswers[qId] || [];

          return (
            <section
              key={qId}
              className="card bg-base-100 border border-base-300 rounded-2xl p-6 shadow-sm space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-bold text-lg leading-snug">
                  <span className="text-primary mr-2">Q{globalIndex + 1}.</span>
                  {q.question_text}
                </h2>
                <span className="badge badge-ghost badge-sm shrink-0 capitalize">
                  {q.question_type.replace('_', ' ')}
                </span>
              </div>

              {q.question_type === 'subjective' ? (
                <textarea
                  rows={4}
                  value={currentSelected[0] ?? ''}
                  onChange={(e) => handleSubjectiveChange(qId, e.target.value)}
                  disabled={isSubmitted}
                  placeholder="Write your clear, complete answer..."
                  aria-label={`Answer for question ${globalIndex + 1}`}
                  className="textarea textarea-bordered w-full"
                />
              ) : (
                <div className="space-y-2.5" role={q.question_type === 'single_correct' ? 'radiogroup' : 'group'}>
                  {(q.options || []).map((opt, optIdx) => {
                    const checked = currentSelected.includes(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'border-primary bg-primary/10 font-medium'
                            : 'border-base-300 hover:bg-base-200'
                        }`}
                      >
                        <input
                          type={q.question_type === 'single_correct' ? 'radio' : 'checkbox'}
                          name={`q-${qId}`}
                          value={opt.id}
                          checked={checked}
                          disabled={isSubmitted}
                          onChange={() =>
                            handleSelectOption(qId, opt.id, q.question_type === 'single_correct')
                          }
                          className={
                            q.question_type === 'single_correct'
                              ? 'radio radio-primary radio-sm'
                              : 'checkbox checkbox-primary checkbox-sm'
                          }
                        />
                        <span className="badge badge-ghost badge-xs font-mono">{optIdx + 1}</span>
                        <span className="text-sm flex-1">{opt.text}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Navigation & Submit */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        {focusMode ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => {
                recordQuestionTime(questions[currentIdx]);
                setCurrentIdx((i) => Math.max(0, i - 1));
              }}
              className="btn btn-outline btn-sm gap-1"
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>
            <button
              type="button"
              disabled={currentIdx >= questions.length - 1}
              onClick={() => {
                recordQuestionTime(questions[currentIdx]);
                setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
              }}
              className="btn btn-outline btn-sm gap-1"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <span className="text-xs text-base-content/60">Review your answers before submitting</span>
        )}

        <button
          type="button"
          onClick={() => handleSubmit(false)}
          disabled={submitting || isSubmitted}
          className="btn btn-primary gap-2 ml-auto"
        >
          <CheckCircle2 className="h-4 w-4" />
          {submitting ? 'Grading...' : isSubmitted ? 'Submitted' : 'Submit Quiz'}
        </button>
      </div>

      {/* Result Modal */}
      <Modal
        open={Boolean(resultSummary)}
        onClose={() => {}}
        title="Quiz Completed!"
      >
        {resultSummary && (
          <div className="flex flex-col items-center text-center gap-4">
            <ScoreRing
              percentage={resultSummary.percentageScored}
              passed={
                quiz.passing_score != null
                  ? resultSummary.percentageScored >= quiz.passing_score
                  : resultSummary.percentageScored >= 50
              }
            />

            <div className="grid grid-cols-3 gap-3 w-full text-sm">
              <div className="bg-success/10 text-success rounded-xl p-2.5">
                <p className="font-bold text-lg">{resultSummary.totalCorrect}</p>
                <p className="text-xs">Correct</p>
              </div>
              <div className="bg-error/10 text-error rounded-xl p-2.5">
                <p className="font-bold text-lg">{resultSummary.totalWrong}</p>
                <p className="text-xs">Wrong</p>
              </div>
              <div className="bg-warning/10 text-warning rounded-xl p-2.5">
                <p className="font-bold text-lg">{resultSummary.notAttempted}</p>
                <p className="text-xs">Skipped</p>
              </div>
            </div>

            {resultSummary.rewards && (
              <div className="alert alert-info text-xs py-2 justify-center">
                <Award className="h-4 w-4 shrink-0" />
                <span>
                  +{resultSummary.rewards.xpEarned} XP &bull; Level {resultSummary.rewards.level} &bull;{' '}
                  {resultSummary.rewards.streak}d streak
                  {resultSummary.rewards.flashcardsCreated > 0
                    ? ` • ${resultSummary.rewards.flashcardsCreated} flashcards added`
                    : ''}
                </span>
              </div>
            )}

            <div className="flex gap-2 w-full pt-2">
              <Link
                href={`/dashboard/quiz/response/${resultSummary.responseId}`}
                className="btn btn-primary flex-1"
              >
                View Detailed Review &amp; AI Coach
              </Link>
            </div>
          </div>
        )}
      </Modal>
    </main>
  );
}
