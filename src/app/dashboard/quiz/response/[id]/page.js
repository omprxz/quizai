'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Brain,
  Sparkles,
  Printer,
  RotateCcw,
  Trophy,
  Clock,
  CheckCircle2,
  XCircle,
  MinusCircle,
} from 'lucide-react';
import showToast from '@/components/showToast';
import { ScoreRing } from '@/components/ui';
import { getUserAiRequestHeaders } from '@/lib/browserCrypto';

function formatTime(s) {
  const sec = Math.max(0, Number(s) || 0);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (h > 0) return `${h}h ${m}m ${rem}s`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

export default function ResponseResultPage() {
  const params = useParams();
  const router = useRouter();
  const responseId = params?.id;

  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [coach, setCoach] = useState(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [creatingRevision, setCreatingRevision] = useState(false);
  const [overrideScores, setOverrideScores] = useState({});
  const [savingGradeId, setSavingGradeId] = useState('');

  useEffect(() => {
    if (!responseId) return;
    let active = true;
    fetch(`/api/quiz/response?id=${encodeURIComponent(responseId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Unable to load result');
        return data;
      })
      .then((data) => {
        if (!active) return;
        setDetails(data);
        if (data.coachAnalysis?.generatedAt) {
          setCoach(data.coachAnalysis);
        }
        const initialOverrides = {};
        for (const q of data.questions || []) {
          if (q.question_type === 'subjective') {
            initialOverrides[String(q._id)] = q.teacherScore ?? q.aiScore ?? 0;
          }
        }
        setOverrideScores(initialOverrides);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Failed to load result');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [responseId]);

  const handleAnalyzeMistakes = async () => {
    setCoachLoading(true);
    try {
      const aiHeaders = await getUserAiRequestHeaders();
      const res = await fetch(`/api/quiz/response/${encodeURIComponent(responseId)}/coach`, {
        method: 'POST',
        headers: aiHeaders,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'AI Study Coach is unavailable');
        return;
      }
      setCoach(data.analysis);
      showToast.success('Study Coach analysis ready!');
    } catch {
      showToast.error('Network error reaching Study Coach');
    } finally {
      setCoachLoading(false);
    }
  };

  const handleCreateRevisionQuiz = async () => {
    setCreatingRevision(true);
    try {
      const aiHeaders = await getUserAiRequestHeaders();
      const res = await fetch('/api/quiz/revision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...aiHeaders },
        body: JSON.stringify({ responseId, total_questions: 5 }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to generate revision quiz');
        return;
      }
      showToast.success('Revision quiz generated!');
      router.push(`/dashboard/quiz/${data.quizId}/view`);
    } catch {
      showToast.error('Network error generating revision quiz');
    } finally {
      setCreatingRevision(false);
    }
  };

  const handleTeacherOverride = async (questionId) => {
    const score = Number(overrideScores[questionId]);
    if (Number.isNaN(score) || score < 0 || score > 10) {
      showToast.error('Score must be between 0 and 10');
      return;
    }
    setSavingGradeId(questionId);
    try {
      const res = await fetch(`/api/quiz/response/${encodeURIComponent(responseId)}/grade`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, teacherScore: score }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to save grade');
        return;
      }
      setDetails((prev) => ({
        ...prev,
        ...data.totals,
        questions: prev.questions.map((q) =>
          String(q._id) === questionId ? { ...q, ...data.question } : q
        ),
      }));
      showToast.success('Teacher score saved!');
    } catch {
      showToast.error('Network error saving grade');
    } finally {
      setSavingGradeId('');
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <span className="loading loading-spinner loading-lg text-primary" />
        <p className="text-sm text-base-content/70">Loading result...</p>
      </div>
    );
  }

  if (error || !details) {
    return (
      <main className="min-h-[60vh] flex flex-col items-center justify-center px-4 gap-4">
        <div className="alert alert-error max-w-md" role="alert">
          <span>{error || 'Result not found'}</span>
        </div>
        <Link href="/dashboard" className="btn btn-outline btn-sm">
          Back to Dashboard
        </Link>
      </main>
    );
  }

  const passingThreshold = details.passing_score ?? details.quizDetails?.passing_score;
  const passed =
    passingThreshold !== null && passingThreshold !== undefined
      ? details.percentage >= passingThreshold
      : details.percentage >= 50;

  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      {/* Header Summary Card */}
      <section className="card bg-base-100 border border-base-300 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-center gap-6">
            <ScoreRing percentage={details.percentage} passed={passed} />
            <div className="space-y-1.5 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <h1 className="text-2xl font-bold">{details.quizDetails?.title || 'Quiz Result'}</h1>
                <span className={`badge ${passed ? 'badge-success' : 'badge-error'}`}>
                  {passed ? 'Passed' : 'Needs Review'}
                </span>
              </div>
              <p className="text-sm text-base-content/75">
                Submitted by <strong>{details.username}</strong> &bull;{' '}
                {new Date(details.createdAt).toLocaleString()}
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs text-base-content/70 pt-1">
                <span className="inline-flex items-center gap-1">
                  <Trophy className="h-4 w-4 text-accent" /> Rank {details.rank} / {details.quizResponsesCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-4 w-4 text-primary" /> {formatTime(details.timeTaken)}
                </span>
                <span className="text-success font-medium">{details.correct} Correct</span>
                <span className="text-error font-medium">{details.wrong} Wrong</span>
                <span className="text-warning font-medium">{details.notAttempted} Skipped</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 print:hidden">
            {details.quiz && (
              <Link
                href={`/dashboard/quiz/${details.quizid}/view`}
                className="btn btn-outline btn-sm gap-1.5"
              >
                <RotateCcw className="h-4 w-4" /> Retake
              </Link>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="btn btn-ghost btn-sm gap-1.5"
            >
              <Printer className="h-4 w-4" /> Print
            </button>
          </div>
        </div>
      </section>

      {/* AI Study Coach */}
      <section className="card bg-base-100 border border-secondary/40 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-secondary/15 text-secondary">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">AI Study Coach</h2>
              <p className="text-xs text-base-content/70">
                Pinpoint weak topics, get simple explanations, and practice only what you missed
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={handleAnalyzeMistakes}
              disabled={coachLoading}
              className="btn btn-secondary btn-sm gap-1.5"
            >
              <Sparkles className="h-4 w-4" />
              {coachLoading ? 'Analyzing...' : coach ? 'Refresh Analysis' : 'Analyze My Mistakes'}
            </button>

            {(details.wrong > 0 || details.notAttempted > 0) && (
              <button
                type="button"
                onClick={handleCreateRevisionQuiz}
                disabled={creatingRevision}
                className="btn btn-primary btn-sm gap-1.5"
              >
                {creatingRevision ? 'Generating...' : 'Generate Weak-Area Revision Quiz'}
              </button>
            )}
          </div>
        </div>

        {coach && (
          <div className="space-y-4 pt-2">
            <p className="text-sm bg-base-200 rounded-xl p-4">{coach.summary}</p>

            {coach.weakTopics?.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-base-content/70">Weak topics:</span>
                {coach.weakTopics.map((topic) => (
                  <span key={topic} className="badge badge-warning badge-outline badge-sm">
                    {topic}
                  </span>
                ))}
              </div>
            )}

            {coach.explanations?.length > 0 && (
              <div className="space-y-3">
                {coach.explanations.map((item, idx) => (
                  <div
                    key={item.questionId || idx}
                    className="border border-base-300 rounded-xl p-4 space-y-1.5"
                  >
                    <p className="font-semibold text-sm">{item.questionText}</p>
                    <p className="text-sm text-base-content/80">{item.explanation}</p>
                    {item.tip && (
                      <p className="text-xs text-secondary font-medium">Tip: {item.tip}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Detailed Question Breakdown */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Answer Review</h2>
        {(details.questions || []).map((q, idx) => {
          const qId = String(q._id);
          const selected = q.selected_answers || [];
          const Icon =
            q.result === 'correct'
              ? CheckCircle2
              : q.result === 'skipped'
              ? MinusCircle
              : XCircle;
          const badgeCls =
            q.result === 'correct'
              ? 'text-success'
              : q.result === 'skipped'
              ? 'text-warning'
              : 'text-error';

          return (
            <article
              key={qId}
              className="card bg-base-100 border border-base-300 rounded-2xl p-5 space-y-3 print:break-inside-avoid"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold text-base">
                  {idx + 1}. {q.question_text}
                </h3>
                <span className={`inline-flex items-center gap-1 text-xs font-semibold capitalize shrink-0 ${badgeCls}`}>
                  <Icon className="h-4 w-4" /> {q.result}
                </span>
              </div>

              {q.question_type !== 'subjective' ? (
                <ul className="space-y-1.5 text-sm">
                  {(q.options || []).map((opt) => {
                    const isCorrectOpt = (q.correct_answers || []).includes(opt.id);
                    const isUserOpt = selected.includes(opt.id);
                    return (
                      <li
                        key={opt.id}
                        className={`px-3 py-2 rounded-xl border text-sm ${
                          isCorrectOpt
                            ? 'border-success bg-success/10 text-success font-medium'
                            : isUserOpt
                            ? 'border-error bg-error/10 text-error'
                            : 'border-base-200 text-base-content/75'
                        }`}
                      >
                        {opt.text}
                        {isCorrectOpt && ' ✓'}
                        {isUserOpt && !isCorrectOpt && ' (Your answer)'}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="space-y-3 text-sm">
                  <div className="bg-base-200 rounded-xl p-3">
                    <p className="text-xs font-semibold text-base-content/60 mb-1">Your Answer</p>
                    <p>{selected[0] || 'Not attempted'}</p>
                  </div>

                  {q.correct_answers?.[0] && (
                    <div className="bg-success/10 rounded-xl p-3">
                      <p className="text-xs font-semibold text-success mb-1">Model Answer</p>
                      <p>{q.correct_answers[0]}</p>
                    </div>
                  )}

                  {(q.finalScore !== null || q.aiScore !== null) && (
                    <div className="border border-base-300 rounded-xl p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">
                          Score: {q.finalScore ?? q.aiScore} / 10
                        </span>
                        <span className="badge badge-outline badge-xs">
                          Graded by: {q.gradedBy || 'ai'}
                        </span>
                      </div>

                      {q.strengths?.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-success">Strengths</p>
                          <ul className="list-disc list-inside text-xs text-base-content/80">
                            {q.strengths.map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {q.missingPoints?.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-warning">Missing Points</p>
                          <ul className="list-disc list-inside text-xs text-base-content/80">
                            {q.missingPoints.map((m, i) => (
                              <li key={i}>{m}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {q.improvedAnswer && (
                        <div>
                          <p className="text-xs font-semibold text-primary">Improved Sample Answer</p>
                          <p className="text-xs text-base-content/80">{q.improvedAnswer}</p>
                        </div>
                      )}

                      {details.isQuizOwner && (
                        <div className="flex items-center gap-2 pt-2 border-t border-base-200 print:hidden">
                          <label className="text-xs font-medium" htmlFor={`override-${qId}`}>
                            Teacher Override (0–10):
                          </label>
                          <input
                            id={`override-${qId}`}
                            type="number"
                            min={0}
                            max={10}
                            step={0.5}
                            value={overrideScores[qId] ?? 0}
                            onChange={(e) =>
                              setOverrideScores((prev) => ({ ...prev, [qId]: e.target.value }))
                            }
                            className="input input-bordered input-xs w-20"
                          />
                          <button
                            type="button"
                            onClick={() => handleTeacherOverride(qId)}
                            disabled={savingGradeId === qId}
                            className="btn btn-primary btn-xs"
                          >
                            {savingGradeId === qId ? 'Saving...' : 'Save Score'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {q.reason && (
                <div className="text-xs text-base-content/75 bg-base-200 rounded-xl p-3">
                  <strong>Explanation:</strong> {q.reason}
                </div>
              )}
            </article>
          );
        })}
      </section>
    </main>
  );
}
