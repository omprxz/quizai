'use client';

import { useState, useRef } from 'react';
import {
  X,
  Upload,
  PlayCircle,
  Globe,
  FileText,
  Link2,
  Plus,
  Image as ImageIcon,
  Video,
  FileSpreadsheet,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import showToast from '@/components/showToast';

export const MAX_CONTEXT_FILES = 6;
export const MAX_CONTEXT_FILE_BYTES = 12 * 1024 * 1024; // 12 MB
export const MAX_CONTEXT_TOTAL_BYTES = 20 * 1024 * 1024; // 20 MB

export const YOUTUBE_TRANSCRIPT_LANGUAGES = [
  { code: 'en', label: 'English (en)' },
  { code: 'auto', label: 'Auto-detect / Original' },
  { code: 'hi', label: 'Hindi (hi)' },
  { code: 'es', label: 'Spanish (es)' },
  { code: 'fr', label: 'French (fr)' },
  { code: 'de', label: 'German (de)' },
  { code: 'pt', label: 'Portuguese (pt)' },
  { code: 'ar', label: 'Arabic (ar)' },
  { code: 'ja', label: 'Japanese (ja)' },
  { code: 'ko', label: 'Korean (ko)' },
  { code: 'zh', label: 'Chinese (zh)' },
];

const ACCEPTED_EXTENSIONS =
  'image/*,video/*,.pdf,.doc,.docx,.txt,.md,.markdown,.csv,.xls,.xlsx';

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isLikelyYouTubeUrl(value) {
  if (!isValidHttpUrl(value)) return false;
  const host = new URL(value.trim()).hostname.replace(/^www\./, '').toLowerCase();
  return (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com'
  );
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function AddContextModal({
  open,
  onClose,
  files,
  onAddFiles,
  onRemoveFile,
  contexts,
  onAddContext,
  onRemoveContext,
}) {
  const [activeTab, setActiveTab] = useState('upload');
  const [dragActive, setDragActive] = useState(false);

  // Media / File URL state
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaLabel, setMediaLabel] = useState('');
  const [mediaKind, setMediaKind] = useState('media_url');

  // YouTube state (transcript NOT fetched on entry!)
  const [ytUrl, setYtUrl] = useState('');
  const [ytLang, setYtLang] = useState('en');
  const [ytLabel, setYtLabel] = useState('');

  // Website / Blog URL state
  const [webUrl, setWebUrl] = useState('');
  const [webLabel, setWebLabel] = useState('');

  // Text / Markdown state
  const [noteFormat, setNoteFormat] = useState('text');
  const [noteLabel, setNoteLabel] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const fileInputRef = useRef(null);

  if (!open) return null;

  const currentFilesBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);

  const handleSelectedFiles = (selectedList) => {
    const selected = Array.from(selectedList || []);
    if (!selected.length) return;

    const valid = [];
    let runningBytes = currentFilesBytes;

    for (const file of selected) {
      if (files.length + valid.length >= MAX_CONTEXT_FILES) {
        showToast.error(`Maximum ${MAX_CONTEXT_FILES} uploaded files allowed.`);
        break;
      }
      if (file.size > MAX_CONTEXT_FILE_BYTES) {
        showToast.error(`${file.name} exceeds the 12 MB per-file limit.`);
        continue;
      }
      if (runningBytes + file.size > MAX_CONTEXT_TOTAL_BYTES) {
        showToast.error('Combined uploaded files cannot exceed 20 MB.');
        break;
      }
      runningBytes += file.size;
      valid.push(file);
    }

    if (valid.length > 0) {
      onAddFiles(valid);
      showToast.success(`Added ${valid.length} file${valid.length > 1 ? 's' : ''}.`);
    }
  };

  const handleAddMediaUrl = () => {
    const trimmed = mediaUrl.trim();
    if (!isValidHttpUrl(trimmed)) {
      showToast.error('Please enter a valid http:// or https:// media/file URL.');
      return;
    }
    onAddContext({
      id: `ctx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: mediaKind,
      url: trimmed,
      label: mediaLabel.trim() || new URL(trimmed).hostname,
    });
    setMediaUrl('');
    setMediaLabel('');
    showToast.success('Media / File URL added to context.');
  };

  const handleAddYouTube = () => {
    const trimmed = ytUrl.trim();
    if (!isLikelyYouTubeUrl(trimmed)) {
      showToast.error('Please enter a valid YouTube URL (youtube.com or youtu.be).');
      return;
    }
    onAddContext({
      id: `ctx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'youtube',
      url: trimmed,
      transcriptLang: ytLang,
      label: ytLabel.trim() || `YouTube (${ytLang})`,
    });
    setYtUrl('');
    setYtLabel('');
    showToast.success('YouTube source queued (transcript will be fetched on generation).');
  };

  const handleAddWebsite = () => {
    const trimmed = webUrl.trim();
    if (!isValidHttpUrl(trimmed)) {
      showToast.error('Please enter a valid http:// or https:// website URL.');
      return;
    }
    onAddContext({
      id: `ctx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'web_url',
      url: trimmed,
      label: webLabel.trim() || new URL(trimmed).hostname,
    });
    setWebUrl('');
    setWebLabel('');
    showToast.success('Website URL added to context.');
  };

  const handleAddTextNote = () => {
    const trimmed = noteContent.trim();
    if (trimmed.length < 10) {
      showToast.error('Please enter at least 10 characters of text or markdown.');
      return;
    }
    onAddContext({
      id: `ctx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: noteFormat,
      content: trimmed.slice(0, 25000),
      label:
        noteLabel.trim() ||
        (noteFormat === 'markdown' ? 'Markdown Notes' : 'Plain Text Notes'),
    });
    setNoteContent('');
    setNoteLabel('');
    showToast.success(`${noteFormat === 'markdown' ? 'Markdown' : 'Text'} context added.`);
  };

  const totalSources = files.length + contexts.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-context-modal-title"
    >
      <div className="bg-base-100 border border-base-300 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-base-300">
          <div>
            <h2 id="add-context-modal-title" className="text-lg font-bold">
              Add Context Sources
            </h2>
            <p className="text-xs text-base-content/70">
              Combine files, URLs, YouTube videos, web pages, and notes to generate richer quizzes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm btn-circle"
            aria-label="Close Add Context modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Source Type Tabs */}
        <div className="px-5 pt-3 border-b border-base-300 flex flex-wrap gap-1.5 pb-3 bg-base-200/40">
          {[
            { id: 'upload', label: 'Upload Files', icon: Upload },
            { id: 'youtube', label: 'YouTube URL', icon: PlayCircle },
            { id: 'web', label: 'Website / Blog', icon: Globe },
            { id: 'media_url', label: 'Media / File URL', icon: Link2 },
            { id: 'notes', label: 'Text / Markdown', icon: FileText },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`btn btn-sm gap-1.5 ${
                  active ? 'btn-primary' : 'btn-ghost bg-base-100 border border-base-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {activeTab === 'upload' && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  handleSelectedFiles(e.dataTransfer.files);
                }}
                className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
                  dragActive
                    ? 'border-primary bg-primary/5'
                    : 'border-base-300 hover:border-primary/60'
                }`}
              >
                <Upload className="h-8 w-8 mx-auto text-primary mb-2" />
                <p className="font-medium text-sm">
                  Drag &amp; drop files here, or browse from your device
                </p>
                <p className="text-xs text-base-content/65 mt-1">
                  Supports Images, Videos, PDF, DOC/DOCX, TXT, MD, CSV, XLS/XLSX (up to{' '}
                  {MAX_CONTEXT_FILES} files, 12 MB each, 20 MB total)
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_EXTENSIONS}
                  onChange={(e) => {
                    handleSelectedFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn btn-primary btn-sm mt-4"
                >
                  Choose Files
                </button>
              </div>
            </div>
          )}

          {activeTab === 'youtube' && (
            <div className="space-y-4">
              <div className="form-control">
                <label className="label py-1">
                  <span className="label-text font-medium">YouTube Video URL</span>
                </label>
                <input
                  type="url"
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="input input-bordered w-full"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Transcript Language</span>
                  </label>
                  <select
                    value={ytLang}
                    onChange={(e) => setYtLang(e.target.value)}
                    className="select select-bordered w-full"
                  >
                    {YOUTUBE_TRANSCRIPT_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Label (optional)</span>
                  </label>
                  <input
                    type="text"
                    value={ytLabel}
                    onChange={(e) => setYtLabel(e.target.value)}
                    placeholder="e.g. Lecture Part 1"
                    className="input input-bordered w-full"
                  />
                </div>
              </div>

              <div className="alert alert-info text-xs py-2.5">
                <span>
                  Transcripts are fetched securely on the server only when you click{' '}
                  <strong>Generate Quiz</strong>.
                </span>
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={handleAddYouTube} className="btn btn-primary btn-sm gap-1">
                  <Plus className="h-4 w-4" /> Add YouTube Video
                </button>
              </div>
            </div>
          )}

          {activeTab === 'web' && (
            <div className="space-y-4">
              <div className="form-control">
                <label className="label py-1">
                  <span className="label-text font-medium">Website / Blog / Article URL</span>
                </label>
                <input
                  type="url"
                  value={webUrl}
                  onChange={(e) => setWebUrl(e.target.value)}
                  placeholder="https://example.com/article"
                  className="input input-bordered w-full"
                />
              </div>
              <div className="form-control">
                <label className="label py-1">
                  <span className="label-text font-medium">Label (optional)</span>
                </label>
                <input
                  type="text"
                  value={webLabel}
                  onChange={(e) => setWebLabel(e.target.value)}
                  placeholder="e.g. Documentation page"
                  className="input input-bordered w-full"
                />
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={handleAddWebsite} className="btn btn-primary btn-sm gap-1">
                  <Plus className="h-4 w-4" /> Add Webpage
                </button>
              </div>
            </div>
          )}

          {activeTab === 'media_url' && (
            <div className="space-y-4">
              <div className="form-control">
                <label className="label py-1">
                  <span className="label-text font-medium">Public Media or Document URL</span>
                </label>
                <input
                  type="url"
                  value={mediaUrl}
                  onChange={(e) => setMediaUrl(e.target.value)}
                  placeholder="https://example.com/slides.pdf or image/video URL"
                  className="input input-bordered w-full"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Source Type</span>
                  </label>
                  <select
                    value={mediaKind}
                    onChange={(e) => setMediaKind(e.target.value)}
                    className="select select-bordered w-full"
                  >
                    <option value="media_url">Auto-detect (Image / Video / PDF / Doc)</option>
                    <option value="image_url">Image URL</option>
                    <option value="video_url">Video URL</option>
                    <option value="file_url">PDF / Document / Spreadsheet URL</option>
                  </select>
                </div>
                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Label (optional)</span>
                  </label>
                  <input
                    type="text"
                    value={mediaLabel}
                    onChange={(e) => setMediaLabel(e.target.value)}
                    placeholder="e.g. Chapter 4 PDF"
                    className="input input-bordered w-full"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={handleAddMediaUrl} className="btn btn-primary btn-sm gap-1">
                  <Plus className="h-4 w-4" /> Attach URL
                </button>
              </div>
            </div>
          )}

          {activeTab === 'notes' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Format</span>
                  </label>
                  <select
                    value={noteFormat}
                    onChange={(e) => setNoteFormat(e.target.value)}
                    className="select select-bordered w-full"
                  >
                    <option value="text">Plain Text</option>
                    <option value="markdown">Markdown</option>
                  </select>
                </div>
                <div className="form-control">
                  <label className="label py-1">
                    <span className="label-text font-medium">Label (optional)</span>
                  </label>
                  <input
                    type="text"
                    value={noteLabel}
                    onChange={(e) => setNoteLabel(e.target.value)}
                    placeholder="e.g. Study Notes"
                    className="input input-bordered w-full"
                  />
                </div>
              </div>
              <div className="form-control">
                <label className="label py-1">
                  <span className="label-text font-medium">Paste Content</span>
                  <span className="label-text-alt">{noteContent.length}/25000</span>
                </label>
                <textarea
                  rows={6}
                  maxLength={25000}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder={
                    noteFormat === 'markdown'
                      ? '# Heading\n- Key concept 1\n- Key concept 2...'
                      : 'Paste lecture notes, syllabus, transcript, or reference material...'
                  }
                  className="textarea textarea-bordered w-full font-mono text-sm"
                />
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={handleAddTextNote} className="btn btn-primary btn-sm gap-1">
                  <Plus className="h-4 w-4" /> Add {noteFormat === 'markdown' ? 'Markdown' : 'Text'}
                </button>
              </div>
            </div>
          )}

          {/* Attached Context Summary inside Modal */}
          {totalSources > 0 && (
            <div className="border-t border-base-300 pt-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-base-content/70">
                <span>Attached Contexts ({totalSources})</span>
                <span>Files: {formatBytes(currentFilesBytes)} / 20 MB</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {files.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-2 bg-base-200 rounded-lg px-3 py-2 text-xs"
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
                      <span className="text-base-content/60 shrink-0">
                        ({formatBytes(file.size)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveFile(idx)}
                      className="btn btn-ghost btn-xs text-error"
                      aria-label={`Remove ${file.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}

                {contexts.map((ctx) => (
                  <div
                    key={ctx.id}
                    className="flex items-center justify-between gap-2 bg-base-200 rounded-lg px-3 py-2 text-xs"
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
                      onClick={() => onRemoveContext(ctx.id)}
                      className="btn btn-ghost btn-xs text-error"
                      aria-label={`Remove ${ctx.label}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-base-300 flex items-center justify-between bg-base-200/30">
          <span className="text-xs text-base-content/70 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-success" />
            {totalSources} source{totalSources === 1 ? '' : 's'} ready
          </span>
          <button type="button" onClick={onClose} className="btn btn-primary btn-sm">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
