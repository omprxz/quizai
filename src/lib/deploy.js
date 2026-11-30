import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const DEPLOY_MODES = {
  quick: {
    id: 'quick',
    label: 'Quick Deploy',
    steps: [
      { id: 'git_pull', label: 'git pull origin main' },
      { id: 'npm_build', label: 'npm run build' },
      { id: 'pm2_restart', label: 'pm2 restart quizai' },
      { id: 'pm2_save', label: 'pm2 save' },
    ],
  },
  full: {
    id: 'full',
    label: 'Full Deploy',
    steps: [
      { id: 'git_pull', label: 'git pull origin main' },
      { id: 'npm_install', label: 'npm install (retry --force on failure)' },
      { id: 'npm_build', label: 'npm run build' },
      { id: 'pm2_restart', label: 'pm2 restart quizai' },
      { id: 'pm2_save', label: 'pm2 save' },
    ],
  },
};

export function getDeployDir(rootDir = process.cwd()) {
  return path.join(rootDir, '.deploy');
}

export function getDeployPaths(rootDir = process.cwd()) {
  const dir = getDeployDir(rootDir);
  return {
    dir,
    stateFile: path.join(dir, 'state.json'),
    logFile: path.join(dir, 'deploy.log'),
  };
}

function isPidAlive(pid) {
  if (!pid || typeof pid !== 'number') return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function readDeployState(rootDir = process.cwd()) {
  const { stateFile } = getDeployPaths(rootDir);
  if (!fs.existsSync(stateFile)) {
    return {
      status: 'idle',
      runId: null,
      mode: null,
      pid: null,
      currentStep: null,
      steps: [],
      startedAt: null,
      finishedAt: null,
      error: null,
      lastDeployment: null,
    };
  }

  try {
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    // Recover cleanly if a previous detached worker crashed unexpectedly
    if (state.status === 'running' && state.pid && !isPidAlive(state.pid)) {
      state.status = 'failed';
      state.finishedAt = new Date().toISOString();
      state.error = state.error || 'Deployment worker exited unexpectedly.';
      fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
    }
    return state;
  } catch {
    return {
      status: 'idle',
      runId: null,
      mode: null,
      pid: null,
      currentStep: null,
      steps: [],
      startedAt: null,
      finishedAt: null,
      error: null,
      lastDeployment: null,
    };
  }
}

export function readDeployLogs(rootDir = process.cwd(), maxLines = 300) {
  const { logFile } = getDeployPaths(rootDir);
  if (!fs.existsSync(logFile)) return '';
  try {
    const raw = fs.readFileSync(logFile, 'utf8');
    const lines = raw.split(/\r?\n/);
    if (lines.length <= maxLines) return raw;
    return lines.slice(-maxLines).join('\n');
  } catch {
    return '';
  }
}

export function startDeployment(mode, rootDir = process.cwd()) {
  const spec = DEPLOY_MODES[mode];
  if (!spec) {
    throw new Error(`Invalid deployment mode: ${mode}`);
  }

  const current = readDeployState(rootDir);
  if (current.status === 'running') {
    const err = new Error('A deployment is already in progress.');
    err.code = 'DEPLOY_IN_PROGRESS';
    throw err;
  }

  const { dir, stateFile, logFile } = getDeployPaths(rootDir);
  fs.mkdirSync(dir, { recursive: true });

  const runId = crypto.randomUUID().slice(0, 8);
  const startedAt = new Date().toISOString();
  const initialState = {
    status: 'running',
    runId,
    mode,
    pid: null,
    currentStep: spec.steps[0].id,
    steps: spec.steps.map((s, i) => ({
      ...s,
      status: i === 0 ? 'running' : 'pending',
    })),
    startedAt,
    finishedAt: null,
    error: null,
    lastDeployment: current.lastDeployment || null,
  };

  fs.writeFileSync(
    logFile,
    `[${startedAt}] Starting ${spec.label} (run ${runId}) in ${rootDir}\n`,
    'utf8'
  );
  fs.writeFileSync(stateFile, JSON.stringify(initialState, null, 2), 'utf8');

  const workerPath = path.join(rootDir, 'scripts', 'deploy-worker.mjs');
  const child = spawn(process.execPath, [workerPath, `--mode=${mode}`, `--run=${runId}`], {
    cwd: rootDir,
    detached: true,
    stdio: 'ignore',
    env: process.env,
  });

  initialState.pid = child.pid || null;
  fs.writeFileSync(stateFile, JSON.stringify(initialState, null, 2), 'utf8');
  child.unref();

  return initialState;
}
