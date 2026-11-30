'use client';

import { useState, useRef, useId } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  PlusCircle,
  X,
  Mic,
  MicOff,
  ChevronRight,
  ChevronLeft,
  Settings2,
  Eye,
  PlayCircle,
  Globe,
  FileText,
  Link2,
  Image as ImageIcon,
  Video,
  FileSpreadsheet,
} from 'lucide-react';
import showToast from '@/components/showToast';
import ApiKeysPanel from '@/components/ApiKeysPanel';
import AddContextModal from '@/components/AddContextModal';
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

const CATEGORIES = [
  { value: '', text: 'Auto-detect with AI' },
  { value: 'art', text: 'Art' },
  { value: 'business', text: 'Business' },
  { value: 'economics', text: 'Economics' },
  { value: 'general_knowledge', text: 'General Knowledge' },
  { value: 'geography', text: 'Geography' },
  { value: 'history', text: 'History' },
  { value: 'languages', text: 'Languages' },
  { value: 'literature', text: 'Literature' },
  { value: 'math', text: 'Math' },
  { value: 'philosophy', text: 'Philosophy' },
  { value: 'psychology', text: 'Psychology' },
  { value: 'science', text: 'Science' },
  { value: 'space', text: 'Space' },
  { value: 'sports', text: 'Sports' },
  { value: 'technology', text: 'Technology' },
];

const QUESTION_TYPES = [
  { id: 'single_correct', label: 'Single Choice' },
  { id: 'multi_correct', label: 'Multi Select' },
  { id: 'subjective', label: 'Subjective (AI Rubric)' },
];

const QUIZ_LANGUAGES = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
  'Portuguese',
  'Arabic',
  'Japanese',
  'Korean',
  'Chinese (Simplified)',
  'Italian',
  'Russian',
  'Bengali',
  'Tamil',
  'Telugu',
  'Marathi',
];

export default function CreateQuizPage() {
  const router = useRouter();
  const titleId = useId();
  const descId = useId();
  const recognitionRef = useRef(null);

  const [step, setStep] = useState(1);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [contextModalOpen, setContextModalOpen] = useState(false);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    files: [],
    contexts: [],
    total_questions: 5,
    visibility: 'public',
    level: 'Medium',
    type: ['single_correct', 'multi_correct'],
    category: '',
    duration: '',
    passing_score: '60',
    language: 'English',
    shuffle_question: false,
    shuffle_option: false,
    theme: 'quizai',
  });

  const handleField = (name, value) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const toggleType = (typeId) => {
    setFormData((prev) => {
      const exists = prev.type.includes(typeId);
      const next = exists ? prev.type.filter((t) => t !== typeId) : [...prev.type, typeId];
      return { ...prev, type: next.length > 0 ? next : [typeId] };
    });
  };

  const handleToggleMic = () => {
    if (typeof window === 'undefined') return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast.error('Voice dictation is not supported in this browser.');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (event) => {
      const spoken = Array.from(event.results)
        .map((r) => r[0].transcript)
        .join(' ')
        .trim();
      if (spoken) {
        setFormData((prev) => ({
          ...prev,
          description: `${prev.description} ${spoken}`.trim().slice(0, 5000),
        }));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  const addFiles = (newFiles) => {
    setFormData((prev) => ({ ...prev, files: [...prev.files, ...newFiles] }));
  };

  const removeFile = (index) => {
    setFormData((prev) => ({
      ...prev,
      files: prev.files.filter((_, idx) => idx !== index),
    }));
  };

  const addContext = (ctx) => {
    setFormData((prev) => ({ ...prev, contexts: [...prev.contexts, ctx] }));
  };

  const removeContext = (id) => {
    setFormData((prev) => ({
      ...prev,
      contexts: prev.contexts.filter((c) => c.id !== id),
    }));
  };

  const hasContextOrDescription =
    formData.description.trim().length >= 3 ||
    formData.files.length > 0 ||
    formData.contexts.length > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!hasContextOrDescription) {
      showToast.error('Please describe your topic or add at least one context source.');
      setStep(1);
      return;
    }

    setLoading(true);
    setProgressMsg('Contacting AI provider & building questions...');
    const timer = setTimeout(() => {
      setProgressMsg('Still working — trying backup models if primary is busy...');
    }, 8000);

    try {
      const fd = new FormData();
      fd.append('title', formData.title.trim());
      fd.append('description', formData.description.trim());
      fd.append('total_questions', String(formData.total_questions));
      fd.append('visibility', formData.visibility);
      fd.append('level', formData.level);
      formData.type.forEach((t) => fd.append('type[]', t));
      fd.append('category', formData.category);
      if (formData.duration) fd.append('duration', String(Number(formData.duration) * 60));
      if (formData.passing_score !== '') fd.append('passing_score', String(formData.passing_score));
      fd.append('language', formData.language.trim() || 'English');
      fd.append('shuffle_question', String(formData.shuffle_question));
      fd.append('shuffle_option', String(formData.shuffle_option));
      fd.append('theme', formData.theme);
      if (formData.contexts.length > 0) {
        fd.append('contexts', JSON.stringify(formData.contexts));
      }
      formData.files.forEach((f) => fd.append('files[]', f));

      const aiHeaders = await getUserAiRequestHeaders();
      const res = await fetch('/api/quiz', { method: 'POST', headers: aiHeaders, body: fd });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Failed to generate quiz');
        return;
      }

      showToast.success('Quiz generated!');
      router.push(`/dashboard/quiz/${data.data.quizId}/edit`);
    } catch {
      showToast.error('Network error while generating quiz');
    } finally {
      clearTimeout(timer);
      setLoading(false);
      setProgressMsg('');
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">AI Quiz Studio</h1>
          <p className="text-sm text-base-content/70">
            3-step wizard to craft accurate, engaging quizzes
          </p>
        </div>

        <ul className="steps steps-horizontal text-xs">
          <li className={`step ${step >= 1 ? 'step-primary' : ''}`}>Topic &amp; Files</li>
          <li className={`step ${step >= 2 ? 'step-primary' : ''}`}>Settings</li>
          <li className={`step ${step >= 3 ? 'step-primary' : ''}`}>Preview &amp; Generate</li>
        </ul>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 card bg-base-100 border border-base-300 rounded-2xl p-6 space-y-5 shadow-sm"
        >
          {step === 1 && (
            <div className="space-y-4">
              <div className="form-control">
                <label htmlFor={titleId} className="label py-1">
                  <span className="label-text font-medium">Quiz Title (optional)</span>
                </label>
                <input
                  id={titleId}
                  type="text"
                  maxLength={250}
                  value={formData.title}
                  onChange={(e) => handleField('title', e.target.value)}
                  placeholder="Leave blank to let AI craft a title"
                  className="input input-bordered w-full"
                />
              </div>

              <div className="form-control">
                <div className="flex items-center justify-between py-1">
                  <label htmlFor={descId} className="label-text font-medium">
                    Topic / Prompt / Study Notes *
                  </label>
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    aria-label={listening ? 'Stop voice dictation' : 'Start voice dictation'}
                    className={`btn btn-xs gap-1 ${listening ? 'btn-error' : 'btn-ghost'}`}
                  >
                    {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    {listening ? 'Stop' : 'Dictate'}
                  </button>
                </div>
                <textarea
                  id={descId}
                  rows={5}
                  maxLength={5000}
                  value={formData.description}
                  onChange={(e) => handleField('description', e.target.value)}
                  placeholder="e.g., Photosynthesis light-dependent reactions and Calvin cycle for high school biology..."
                  className="textarea textarea-bordered w-full"
                />
                <span className="text-xs text-base-content/60 text-right mt-1">
                  {5000 - formData.description.length} characters remaining
                </span>
              </div>

              {/* Multi-Source Add Context Section */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="label-text font-medium block">
                      Context Sources (optional)
                    </span>
                    <p className="text-xs text-base-content/65">
                      Attach files, YouTube videos, web articles, media URLs, or Markdown/text notes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setContextModalOpen(true)}
                    className="btn btn-outline btn-primary btn-sm gap-1.5"
                  >
                    <PlusCircle className="h-4 w-4" />
                    Add Context
                  </button>
                </div>

                {(formData.files.length > 0 || formData.contexts.length > 0) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {formData.files.map((file, idx) => (
                      <div
                        key={`${file.name}-${idx}`}
                        className="flex items-center justify-between gap-2 bg-base-200 border border-base-300 rounded-xl px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {file.type.startsWith('image/') ? (
                            <ImageIcon className="h-4 w-4 text-primary shrink-0" />
                          ) : file.type.startsWith('video/') ? (
                            <Video className="h-4 w-4 text-secondary shrink-0" />
                          ) : /\.(csv|xlsx|xls)$/i.test(file.name) ? (
                            <FileSpreadsheet className="h-4 w-4 text-success shrink-0" />
                          ) : (
                            <FileText className="h-4 w-4 text-info shrink-0" />
                          )}
                          <span className="truncate font-medium">{file.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFile(idx)}
                          className="btn btn-ghost btn-xs hover:text-error"
                          aria-label={`Remove ${file.name}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}

                    {formData.contexts.map((ctx) => (
                      <div
                        key={ctx.id}
                        className="flex items-center justify-between gap-2 bg-base-200 border border-base-300 rounded-xl px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {ctx.type === 'youtube' ? (
                            <PlayCircle className="h-4 w-4 text-error shrink-0" />
                          ) : ctx.type === 'web_url' ? (
                            <Globe className="h-4 w-4 text-info shrink-0" />
                          ) : ctx.type === 'text' || ctx.type === 'markdown' ? (
                            <FileText className="h-4 w-4 text-accent shrink-0" />
                          ) : (
                            <Link2 className="h-4 w-4 text-primary shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-medium">{ctx.label}</p>
                            <p className="truncate text-[11px] text-base-content/60">
                              {ctx.type === 'youtube'
                                ? `YouTube (${ctx.transcriptLang})`
                                : ctx.url || `${ctx.content?.length || 0} chars`}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeContext(ctx.id)}
                          className="btn btn-ghost btn-xs hover:text-error"
                          aria-label={`Remove ${ctx.label}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!hasContextOrDescription) {
                      showToast.error('Please enter a topic description or add a context source first.');
                      return;
                    }
                    setStep(2);
                  }}
                  className="btn btn-primary gap-1"
                >
                  Next: Settings <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Number of Questions (1–30)</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={formData.total_questions}
                    onChange={(e) => handleField('total_questions', Number(e.target.value))}
                    className="input input-bordered w-full"
                  />
                </div>

                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Difficulty</span>
                  </label>
                  <select
                    value={formData.level}
                    onChange={(e) => handleField('level', e.target.value)}
                    className="select select-bordered w-full"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                    <option value="Expert">Expert</option>
                  </select>
                </div>

                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Quiz Language</span>
                  </label>
                  <select
                    value={formData.language}
                    onChange={(e) => handleField('language', e.target.value)}
                    className="select select-bordered w-full"
                  >
                    {QUIZ_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Category</span>
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => handleField('category', e.target.value)}
                    className="select select-bordered w-full"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.text}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Time Limit (minutes, optional)</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={formData.duration}
                    onChange={(e) => handleField('duration', e.target.value)}
                    placeholder="No limit"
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
                    value={formData.passing_score}
                    onChange={(e) => handleField('passing_score', e.target.value)}
                    placeholder="e.g. 60"
                    className="input input-bordered w-full"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span className="label-text font-medium block">Question Types</span>
                <div className="flex flex-wrap gap-2">
                  {QUESTION_TYPES.map((qt) => {
                    const active = formData.type.includes(qt.id);
                    return (
                      <button
                        key={qt.id}
                        type="button"
                        onClick={() => toggleType(qt.id)}
                        className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`}
                      >
                        {qt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Visibility</span>
                  </label>
                  <select
                    value={formData.visibility}
                    onChange={(e) => handleField('visibility', e.target.value)}
                    className="select select-bordered w-full"
                  >
                    <option value="public">Public (anyone with link)</option>
                    <option value="private">Private (only you)</option>
                  </select>
                </div>

                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Quiz Theme</span>
                  </label>
                  <select
                    value={formData.theme}
                    onChange={(e) => handleField('theme', e.target.value)}
                    className="select select-bordered w-full capitalize"
                  >
                    {THEMES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                <label className="label cursor-pointer gap-2">
                  <input
                    type="checkbox"
                    checked={formData.shuffle_question}
                    onChange={(e) => handleField('shuffle_question', e.target.checked)}
                    className="checkbox checkbox-primary checkbox-sm"
                  />
                  <span className="label-text">Shuffle questions</span>
                </label>

                <label className="label cursor-pointer gap-2">
                  <input
                    type="checkbox"
                    checked={formData.shuffle_option}
                    onChange={(e) => handleField('shuffle_option', e.target.checked)}
                    className="checkbox checkbox-primary checkbox-sm"
                  />
                  <span className="label-text">Shuffle options</span>
                </label>
              </div>

              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(1)} className="btn btn-ghost gap-1">
                  <ChevronLeft className="h-4 w-4" /> Back
                </button>
                <button type="button" onClick={() => setStep(3)} className="btn btn-primary gap-1">
                  Next: Review <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-primary font-semibold">
                <Settings2 className="h-5 w-5" />
                <span>Ready to Generate</span>
              </div>

              <div className="bg-base-200 rounded-xl p-4 space-y-2 text-sm">
                <p><strong>Title:</strong> {formData.title || 'Auto-generated by AI'}</p>
                <p><strong>Questions:</strong> {formData.total_questions} ({formData.type.join(', ')})</p>
                <p><strong>Difficulty &amp; Language:</strong> {formData.level} &bull; {formData.language}</p>
                <p>
                  <strong>Context Sources:</strong> {formData.files.length} file(s),{' '}
                  {formData.contexts.length} URL/note source(s)
                </p>
              </div>

              {loading && (
                <div className="alert alert-info text-sm" role="status">
                  <span className="loading loading-spinner loading-sm" />
                  <span>{progressMsg}</span>
                </div>
              )}

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setStep(2)}
                  className="btn btn-ghost gap-1"
                >
                  <ChevronLeft className="h-4 w-4" /> Back
                </button>
                <button type="submit" disabled={loading} className="btn btn-primary gap-2">
                  <Sparkles className="h-4 w-4" />
                  {loading ? 'Generating...' : 'Generate Quiz'}
                </button>
              </div>
            </div>
          )}
        </form>

        {/* Live Preview Card */}
        <div className="space-y-4">
        <aside
          data-theme={formData.theme}
          className="card bg-base-100 border border-base-300 rounded-2xl p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
            <Eye className="h-4 w-4" /> Live Card Preview
          </div>
          <h2 className="text-lg font-bold leading-snug">
            {formData.title.trim() || 'Your AI Quiz Title'}
          </h2>
          <p className="text-xs text-base-content/75 line-clamp-3">
            {formData.description.trim() || 'Your topic description will guide the AI...'}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <span className="badge badge-primary badge-sm">{formData.level}</span>
            <span className="badge badge-outline badge-sm">{formData.total_questions} Qs</span>
            <span className="badge badge-outline badge-sm">{formData.language}</span>
            <span className="badge badge-secondary badge-sm">{formData.visibility}</span>
          </div>
        </aside>

        <ApiKeysPanel compact />
        </div>
      </div>

      <AddContextModal
        open={contextModalOpen}
        onClose={() => setContextModalOpen(false)}
        files={formData.files}
        onAddFiles={addFiles}
        onRemoveFile={removeFile}
        contexts={formData.contexts}
        onAddContext={addContext}
        onRemoveContext={removeContext}
      />
    </main>
  );
}
