'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Save, Sparkles, Plus, Trash2, ArrowLeft } from 'lucide-react';
import showToast from '@/components/showToast';
import { Modal } from '@/components/ui';
import { getUserAiRequestHeaders } from '@/lib/browserCrypto';

const THEMES = [
  'quizai',
  'quizai-dark',
  'autumn',
  'night',
  'light',
  'dark',
  'coffee',
  'corporate',
  'retro',
  'black',
  'valentine',
];

export default function EditQuizPage() {
  const params = useParams();
  const router = useRouter();
  const quizid = params?.quizid;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [quiz, setQuiz] = useState(null);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiConfig, setAiConfig] = useState({
    description: '',
    total_questions: 3,
    level: 'Medium',
    language: 'English',
    type: ['single_correct'],
  });

  useEffect(() => {
    if (!quizid) return;
    let active = true;
    fetch(`/api/quiz/edit/${encodeURIComponent(quizid)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Unable to load quiz');
        return data.quiz;
      })
      .then((q) => {
        if (!active) return;
        setQuiz({
          ...q,
          duration: q.duration ?? '',
          passing_score: q.passing_score ?? '',
        });
        setAiConfig((prev) => ({
          ...prev,
          description: q.description || '',
          level: q.level || 'Medium',
          language: q.language || 'English',
        }));
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [quizid]);

  const updateQuestion = (index, patch) => {
    setQuiz((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)),
    }));
  };

  const updateOptionText = (qIndex, optId, text) => {
    setQuiz((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) =>
        i === qIndex
          ? {
              ...q,
              options: q.options.map((o) => (o.id === optId ? { ...o, text } : o)),
            }
          : q
      ),
    }));
  };

  const toggleCorrectOption = (qIndex, optId) => {
    setQuiz((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== qIndex) return q;
        if (q.question_type === 'single_correct') {
          return { ...q, correct_answers: [optId] };
        }
        const curr = (q.correct_answers || []).map(Number);
        const next = curr.includes(optId) ? curr.filter((x) => x !== optId) : [...curr, optId];
        return { ...q, correct_answers: next.length ? next : [optId] };
      }),
    }));
  };

  const addBlankQuestion = () => {
    setQuiz((prev) => ({
      ...prev,
      questions: [
        ...prev.questions,
        {
          question_type: 'single_correct',
          question_text: 'New question',
          options: [
            { id: 1, text: 'Option A' },
            { id: 2, text: 'Option B' },
            { id: 3, text: 'Option C' },
            { id: 4, text: 'Option D' },
          ],
          correct_answers: [1],
          reason: '',
          topic: '',
        },
      ],
    }));
  };

  const removeQuestion = (index) => {
    if ((quiz?.questions?.length || 0) <= 1) {
      showToast.error('A quiz must have at least 1 question.');
      return;
    }
    setQuiz((prev) => ({
      ...prev,
      questions: prev.questions.filter((_, i) => i !== index),
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!quiz) return;
    setSaving(true);
    try {
      const payload = {
        title: quiz.title,
        description: quiz.description,
        visibility: quiz.visibility,
        level: quiz.level,
        category: quiz.category || 'general_knowledge',
        duration: quiz.duration !== '' && quiz.duration !== null ? Number(quiz.duration) : null,
        passing_score:
          quiz.passing_score !== '' && quiz.passing_score !== null
            ? Number(quiz.passing_score)
            : null,
        language: quiz.language,
        shuffle_question: Boolean(quiz.shuffle_question),
        shuffle_option: Boolean(quiz.shuffle_option),
        theme: quiz.theme || 'quizai',
        questions: quiz.questions,
      };

      const res = await fetch(`/api/quiz/edit/${encodeURIComponent(quizid)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to save changes');
        return;
      }
      showToast.success('Quiz saved!');
      router.refresh();
    } catch {
      showToast.error('Network error while saving quiz');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateMore = async (e) => {
    e.preventDefault();
    setAiGenerating(true);
    try {
      const aiHeaders = await getUserAiRequestHeaders();
      const res = await fetch('/api/quiz/edit/add/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...aiHeaders },
        body: JSON.stringify({
          ...aiConfig,
          oldQuestions: (quiz?.questions || []).map((q) => q.question_text),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Unable to generate questions');
        return;
      }
      setQuiz((prev) => ({
        ...prev,
        questions: [...prev.questions, ...(data.questions || [])],
      }));
      setAiOpen(false);
      showToast.success(`Added ${data.questions?.length || 0} AI questions! Click Save to persist.`);
    } catch {
      showToast.error('Network error generating questions');
    } finally {
      setAiGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <span className="loading loading-spinner loading-lg text-primary" />
      </div>
    );
  }

  if (error || !quiz) {
    return (
      <main className="max-w-xl mx-auto px-4 py-12 text-center space-y-4">
        <div className="alert alert-error">{error || 'Quiz not found'}</div>
        <Link href="/dashboard" className="btn btn-outline btn-sm">
          Back to Dashboard
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href="/dashboard" className="btn btn-ghost btn-sm btn-circle" aria-label="Back">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <h1 className="text-2xl font-bold">Edit Quiz</h1>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAiOpen(true)}
            className="btn btn-secondary btn-sm gap-1.5"
          >
            <Sparkles className="h-4 w-4" /> Add with AI
          </button>
          <button type="button" onClick={addBlankQuestion} className="btn btn-outline btn-sm gap-1.5">
            <Plus className="h-4 w-4" /> Add Manual
          </button>
          <Link href={`/dashboard/quiz/${quizid}/view`} className="btn btn-ghost btn-sm">
            Preview
          </Link>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <section className="card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="form-control md:col-span-2">
              <label className="label py-1">
                <span className="label-text font-medium">Title</span>
              </label>
              <input
                type="text"
                value={quiz.title || ''}
                onChange={(e) => setQuiz((p) => ({ ...p, title: e.target.value }))}
                className="input input-bordered w-full"
                required
              />
            </div>
            <div className="form-control md:col-span-2">
              <label className="label py-1">
                <span className="label-text font-medium">Description</span>
              </label>
              <textarea
                rows={3}
                value={quiz.description || ''}
                onChange={(e) => setQuiz((p) => ({ ...p, description: e.target.value }))}
                className="textarea textarea-bordered w-full"
                required
              />
            </div>

            <div className="form-control">
              <label className="label py-1">
                <span className="label-text font-medium">Visibility</span>
              </label>
              <select
                value={quiz.visibility}
                onChange={(e) => setQuiz((p) => ({ ...p, visibility: e.target.value }))}
                className="select select-bordered w-full"
              >
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </div>

            <div className="form-control">
              <label className="label py-1">
                <span className="label-text font-medium">Theme</span>
              </label>
              <select
                value={quiz.theme || 'quizai'}
                onChange={(e) => setQuiz((p) => ({ ...p, theme: e.target.value }))}
                className="select select-bordered w-full capitalize"
              >
                {THEMES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-control">
              <label className="label py-1">
                <span className="label-text font-medium">Duration (seconds, optional)</span>
              </label>
              <input
                type="number"
                min={30}
                max={36000}
                value={quiz.duration}
                onChange={(e) => setQuiz((p) => ({ ...p, duration: e.target.value }))}
                placeholder="No time limit"
                className="input input-bordered w-full"
              />
            </div>

            <div className="form-control">
              <label className="label py-1">
                <span className="label-text font-medium">Passing Score % (optional)</span>
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={quiz.passing_score}
                onChange={(e) => setQuiz((p) => ({ ...p, passing_score: e.target.value }))}
                placeholder="60"
                className="input input-bordered w-full"
              />
            </div>
          </div>
        </section>

        <section className="space-y-4">
          {quiz.questions.map((q, qIdx) => (
            <article
              key={q._id || qIdx}
              className="card bg-base-100 border border-base-300 rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-primary">
                  Question {qIdx + 1} ({q.question_type.replace('_', ' ')})
                </span>
                <button
                  type="button"
                  onClick={() => removeQuestion(qIdx)}
                  aria-label={`Remove question ${qIdx + 1}`}
                  className="btn btn-ghost btn-xs text-error"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <input
                type="text"
                value={q.question_text}
                onChange={(e) => updateQuestion(qIdx, { question_text: e.target.value })}
                className="input input-bordered w-full"
                required
              />

              {q.question_type === 'subjective' ? (
                <textarea
                  rows={3}
                  value={q.correct_answers?.[0] ?? ''}
                  onChange={(e) => updateQuestion(qIdx, { correct_answers: [e.target.value] })}
                  placeholder="Model answer"
                  className="textarea textarea-bordered w-full"
                />
              ) : (
                <div className="space-y-2">
                  {(q.options || []).map((opt) => {
                    const isCorrect = (q.correct_answers || []).map(Number).includes(opt.id);
                    return (
                      <div key={opt.id} className="flex items-center gap-2">
                        <input
                          type={q.question_type === 'single_correct' ? 'radio' : 'checkbox'}
                          name={`edit-q-${qIdx}`}
                          checked={isCorrect}
                          onChange={() => toggleCorrectOption(qIdx, opt.id)}
                          aria-label={`Mark option ${opt.id} correct`}
                          className={
                            q.question_type === 'single_correct'
                              ? 'radio radio-success radio-sm'
                              : 'checkbox checkbox-success checkbox-sm'
                          }
                        />
                        <input
                          type="text"
                          value={opt.text}
                          onChange={(e) => updateOptionText(qIdx, opt.id, e.target.value)}
                          className="input input-bordered input-sm flex-1"
                          required
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <input
                type="text"
                value={q.reason || ''}
                onChange={(e) => updateQuestion(qIdx, { reason: e.target.value })}
                placeholder="Explanation / reason (optional)"
                className="input input-bordered input-sm w-full"
              />
            </article>
          ))}
        </section>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn btn-primary gap-2">
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Quiz'}
          </button>
        </div>
      </form>

      <Modal open={aiOpen} onClose={() => setAiOpen(false)} title="Add Questions with AI">
        <form onSubmit={handleGenerateMore} className="space-y-4">
          <div className="form-control">
            <label className="label py-1">
              <span className="label-text text-sm font-medium">Focus Topic</span>
            </label>
            <textarea
              rows={3}
              value={aiConfig.description}
              onChange={(e) => setAiConfig((p) => ({ ...p, description: e.target.value }))}
              className="textarea textarea-bordered w-full"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="form-control">
              <label className="label py-1">
                <span className="label-text text-sm font-medium">Count (1–15)</span>
              </label>
              <input
                type="number"
                min={1}
                max={15}
                value={aiConfig.total_questions}
                onChange={(e) =>
                  setAiConfig((p) => ({ ...p, total_questions: Number(e.target.value) }))
                }
                className="input input-bordered input-sm w-full"
              />
            </div>
            <div className="form-control">
              <label className="label py-1">
                <span className="label-text text-sm font-medium">Difficulty</span>
              </label>
              <select
                value={aiConfig.level}
                onChange={(e) => setAiConfig((p) => ({ ...p, level: e.target.value }))}
                className="select select-bordered select-sm w-full"
              >
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>
          </div>
          <div className="modal-action">
            <button type="button" onClick={() => setAiOpen(false)} className="btn btn-ghost btn-sm">
              Cancel
            </button>
            <button type="submit" disabled={aiGenerating} className="btn btn-secondary btn-sm gap-1">
              <Sparkles className="h-4 w-4" />
              {aiGenerating ? 'Generating...' : 'Generate'}
            </button>
          </div>
        </form>
      </Modal>
    </main>
  );
}
