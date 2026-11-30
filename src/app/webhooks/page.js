'use client';

import { useState, useEffect, useCallback, useRef, useId } from 'react';
import {
  Lock,
  Unlock,
  Rocket,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Loader2,
  Clock,
  Terminal,
  Copy,
  Eye,
  EyeOff,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import showToast from '@/components/showToast';

const DEPLOY_DESCRIPTIONS = {
  quick: {
    title: 'Quick Deploy',
    subtitle: 'Code & static/UI changes without reinstalling packages',
    steps: [
      'git stash',
      'git pull origin main',
      'npm run build',
      'pm2 restart quizai --update-env',
      'pm2 save',
    ],
  },
  full: {
    title: 'Full Deploy',
    subtitle: 'Includes npm install (auto-retries with --force if install fails)',
    steps: [
      'git stash',
      'git pull origin main',
      'npm install (auto-retry npm install --force)',
      'npm run build',
      'pm2 restart quizai --update-env',
      'pm2 save',
    ],
  },
};

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function formatDuration(startIso, endIso) {
  if (!startIso || !endIso) return null;
  const ms = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  const sec = Math.round(ms / 1000);
  return sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${sec % 60}s`;
}

function StatusBadge({ status }) {
  const map = {
    idle: 'bg-slate-100 text-slate-700 border-slate-200',
    running: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    failed: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  const cls = map[status] || map.idle;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${cls}`}
    >
      {status === 'running' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {status === 'success' && <CheckCircle2 className="h-3.5 w-3.5" />}
      {status === 'failed' && <XCircle className="h-3.5 w-3.5" />}
      {(!status || status === 'idle') && <Clock className="h-3.5 w-3.5" />}
      <span className="capitalize">{status || 'idle'}</span>
    </span>
  );
}

export default function WebhooksDeployPage() {
  const secretInputId = useId();
  const logContainerRef = useRef(null);

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [authError, setAuthError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const [deployState, setDeployState] = useState(null);
  const [logs, setLogs] = useState('');
  const [confirmMode, setConfirmMode] = useState(null);
  const [triggering, setTriggering] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/webhooks/status', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.status === 503 && data?.code === 'DEPLOY_NOT_CONFIGURED') {
        setConfigured(false);
        setAuthenticated(false);
        return;
      }
      if (res.status === 401) {
        setConfigured(true);
        setAuthenticated(false);
        return;
      }
      if (res.ok && data) {
        setConfigured(true);
        setAuthenticated(true);
        setDeployState(data.state || null);
        setLogs(data.logs || '');
      }
    } catch {
      // Transient 502/network error during PM2 restart — keep polling silently
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(fetchStatus, 0);
    return () => clearTimeout(id);
  }, [fetchStatus]);

  useEffect(() => {
    if (!authenticated || deployState?.status !== 'running') return undefined;
    const id = setInterval(fetchStatus, 1500);
    return () => clearInterval(id);
  }, [authenticated, deployState?.status, fetchStatus]);

  useEffect(() => {
    if (autoScroll && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  const handleUnlock = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (!secret.trim()) {
      setAuthError('Enter your DEPLOY_SECRET.');
      return;
    }
    setUnlocking(true);
    try {
      const res = await fetch('/api/webhooks/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: secret.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.message || 'Authentication failed.');
        return;
      }
      setSecret('');
      setAuthenticated(true);
      await fetchStatus();
      showToast.success('Deploy console unlocked');
    } catch {
      setAuthError('Network error while verifying secret.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleLock = async () => {
    try {
      await fetch('/api/webhooks/auth', { method: 'DELETE' });
    } catch {
      // ignore
    }
    setAuthenticated(false);
    setDeployState(null);
    setLogs('');
  };

  const handleConfirmDeploy = async () => {
    if (!confirmMode || triggering) return;
    const mode = confirmMode;
    setTriggering(true);
    try {
      const res = await fetch('/api/webhooks/deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, confirm: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast.error(data.message || 'Could not start deployment');
        return;
      }
      setConfirmMode(null);
      setDeployState(data.state);
      showToast.success(data.message || 'Deployment started');
      await fetchStatus();
    } catch {
      showToast.error('Network error while starting deployment');
    } finally {
      setTriggering(false);
    }
  };

  const handleCopyLogs = async () => {
    if (!logs) return;
    try {
      await navigator.clipboard.writeText(logs);
      showToast.success('Logs copied');
    } catch {
      showToast.error('Unable to copy logs');
    }
  };

  const isRunning = deployState?.status === 'running';
  const last = deployState?.lastDeployment;

  return (
    <div
      data-theme="quizai"
      className="min-h-screen bg-slate-50 text-slate-900 px-4 py-8 md:py-12"
    >
      {checkingAuth ? (
        <main className="max-w-md mx-auto mt-20 bg-white border border-slate-200 rounded-2xl p-8 shadow-sm text-center">
          <Loader2 className="h-6 w-6 animate-spin mx-auto text-indigo-600" />
          <p className="text-sm text-slate-600 mt-3">Checking deploy session...</p>
        </main>
      ) : !configured ? (
        <main className="max-w-lg mx-auto mt-16 bg-white border border-amber-200 rounded-2xl p-8 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-amber-700 font-bold text-lg">
            <AlertTriangle className="h-5 w-5" />
            <span>DEPLOY_SECRET Not Configured</span>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            This deployment console is disabled until you configure a server-side{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-xs">
              DEPLOY_SECRET
            </code>{' '}
            in your VPS <code className="font-mono text-xs">.env</code> file
            and restart PM2 with <code className="font-mono text-xs">--update-env</code>.
          </p>
        </main>
      ) : !authenticated ? (
        <main className="max-w-md mx-auto mt-16 bg-white border border-slate-200 rounded-2xl p-7 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">QuizAI Deploy Console</h1>
              <p className="text-xs text-slate-500">quizai.dailybuild.tech · Protected by DEPLOY_SECRET</p>
            </div>
          </div>

          {authError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700" role="alert">
              {authError}
            </div>
          )}

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label htmlFor={secretInputId} className="block text-sm font-medium text-slate-700 mb-1.5">
                Deploy Secret
              </label>
              <div className="relative flex items-center">
                <input
                  id={secretInputId}
                  type={showSecret ? 'text' : 'password'}
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder="Enter server DEPLOY_SECRET"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((p) => !p)}
                  aria-label={showSecret ? 'Hide deploy secret' : 'Show deploy secret'}
                  className="absolute right-2.5 text-slate-500 hover:text-slate-800 p-1"
                >
                  {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={unlocking}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 px-4 text-sm transition-colors disabled:opacity-60"
            >
              {unlocking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
              <span>{unlocking ? 'Verifying...' : 'Unlock Deploy Console'}</span>
            </button>
          </form>
        </main>
      ) : (
        <main className="max-w-5xl mx-auto space-y-6">
          {/* Header */}
          <header className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl font-bold tracking-tight">QuizAI Deploy Console</h1>
                <StatusBadge status={deployState?.status || 'idle'} />
              </div>
              <p className="text-xs text-slate-500 font-mono">
                quizai.dailybuild.tech · /var/www/quizai · pm2: quizai · port 4050
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={fetchStatus}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </button>
              <button
                type="button"
                onClick={handleLock}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-xs font-medium text-slate-700"
              >
                <Lock className="h-3.5 w-3.5" /> Lock
              </button>
            </div>
          </header>

          {/* Last Deployment Summary */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Last Completed Deployment
                </h2>
                {last ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-sm">
                    <StatusBadge status={last.status} />
                    <span className="font-semibold capitalize">{last.mode} Deploy</span>
                    <span className="text-slate-500 font-mono text-xs">#{last.runId}</span>
                    <span className="text-slate-600 text-xs">
                      {formatDate(last.finishedAt || last.startedAt)}
                    </span>
                    {formatDuration(last.startedAt, last.finishedAt) && (
                      <span className="text-xs text-slate-500">
                        ({formatDuration(last.startedAt, last.finishedAt)})
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="mt-1.5 text-sm text-slate-500">No deployment recorded yet.</p>
                )}
              </div>
              {last?.error && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 max-w-md">
                  {last.error}
                </p>
              )}
            </div>
          </section>

          {/* Deploy Action Cards */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(['quick', 'full']).map((modeKey) => {
              const spec = DEPLOY_DESCRIPTIONS[modeKey];
              return (
                <article
                  key={modeKey}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-slate-900">{spec.title}</h2>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                        {modeKey}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{spec.subtitle}</p>
                    <ol className="space-y-1 text-xs font-mono text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                      {spec.steps.map((s, idx) => (
                        <li key={s}>
                          {idx + 1}. {s}
                        </li>
                      ))}
                    </ol>
                  </div>

                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => setConfirmMode(modeKey)}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                      modeKey === 'quick'
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <Rocket className="h-4 w-4" />
                    <span>{isRunning ? 'Deployment Running...' : `Run ${spec.title}`}</span>
                  </button>
                </article>
              );
            })}
          </section>

          {/* Active / Recent Progress Steps */}
          {Array.isArray(deployState?.steps) && deployState.steps.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Deployment Progress{' '}
                  {deployState.runId && (
                    <span className="font-mono text-xs text-slate-500 ml-1">
                      (#{deployState.runId} · {deployState.mode})
                    </span>
                  )}
                </h2>
                {deployState.error && (
                  <span className="text-xs font-medium text-rose-700">{deployState.error}</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {deployState.steps.map((step) => {
                  const styleMap = {
                    done: 'bg-emerald-50 border-emerald-200 text-emerald-800',
                    running: 'bg-indigo-50 border-indigo-200 text-indigo-800',
                    failed: 'bg-rose-50 border-rose-200 text-rose-800',
                    skipped: 'bg-slate-50 border-slate-200 text-slate-400',
                    pending: 'bg-slate-50 border-slate-200 text-slate-600',
                  };
                  return (
                    <div
                      key={step.id}
                      className={`rounded-xl border px-3 py-2.5 text-xs flex items-center gap-2 ${
                        styleMap[step.status] || styleMap.pending
                      }`}
                    >
                      {step.status === 'running' && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
                      {step.status === 'done' && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                      {step.status === 'failed' && <XCircle className="h-3.5 w-3.5 shrink-0" />}
                      {(step.status === 'pending' || step.status === 'skipped') && (
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="font-mono truncate" title={step.label}>
                        {step.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Logs */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-slate-600" />
                <h2 className="text-sm font-bold text-slate-900">Deployment Logs</h2>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoScroll}
                    onChange={(e) => setAutoScroll(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Auto-scroll
                </label>
                <button
                  type="button"
                  onClick={handleCopyLogs}
                  disabled={!logs}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
              </div>
            </div>

            <pre
              ref={logContainerRef}
              className="bg-slate-950 text-slate-100 rounded-xl p-4 text-xs font-mono leading-relaxed h-80 overflow-y-auto whitespace-pre-wrap break-words"
            >
              {logs || 'No deployment logs yet.'}
            </pre>
          </section>
        </main>
      )}

      {/* Confirmation Modal */}
      {confirmMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-deploy-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="space-y-1">
              <h2 id="confirm-deploy-title" className="text-lg font-bold text-slate-900">
                Confirm {DEPLOY_DESCRIPTIONS[confirmMode].title}
              </h2>
              <p className="text-xs text-slate-600">
                Target: <span className="font-mono">/var/www/quizai</span> · PM2{' '}
                <span className="font-mono">quizai</span>
              </p>
            </div>

            <ol className="space-y-1 text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3">
              {DEPLOY_DESCRIPTIONS[confirmMode].steps.map((s, idx) => (
                <li key={s}>
                  {idx + 1}. {s}
                </li>
              ))}
            </ol>

            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Safety guarantee: if git pull, install, or <code className="font-mono">npm run build</code>{' '}
              fails, PM2 will <strong>not</strong> restart the running application.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={triggering}
                onClick={() => setConfirmMode(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={triggering}
                onClick={handleConfirmDeploy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {triggering ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />}
                <span>{triggering ? 'Starting...' : 'Confirm & Deploy'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
