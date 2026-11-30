import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const DEPLOY_MODES = {
  quick: {
    id: 'quick',
    label: 'Quick Deploy',
    steps: [
      { id: 'git_stash', label: 'git stash' },
      { id: 'git_pull', label: 'git pull origin main' },
      { id: 'npm_build', label: 'npm run build' },
      { id: 'pm2_save', label: 'pm2 save' },
      { id: 'pm2_restart', label: 'pm2 restart quizai' },
    ],
  },
  full: {
    id: 'full',
    label: 'Full Deploy',
    steps: [
      { id: 'git_stash', label: 'git stash' },
      { id: 'git_pull', label: 'git pull origin main' },
      { id: 'npm_install', label: 'npm install (retry --force on failure)' },
      { id: 'npm_build', label: 'npm run build' },
      { id: 'pm2_save', label: 'pm2 save' },
      { id: 'pm2_restart', label: 'pm2 restart quizai' },
    ],
  },
};

const STARTUP_GRACE_MS = 5000;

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
  } catch (err) {
    // EPERM means process exists under another user/context
    return err?.code === 'EPERM';
  }
}

export function readDeployState(rootDir = process.cwd()) {
  const { stateFile } = getDeployPaths(rootDir);
  if (!fs.existsSync(/*turbopackIgnore: true*/ stateFile)) {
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
    const state = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ stateFile, 'utf8'));
    if (state.status === 'running') {
      const startedMs = state.startedAt ? new Date(state.startedAt).getTime() : 0;
      const pastGrace = !startedMs || Date.now() - startedMs > STARTUP_GRACE_MS;

      if (state.pid) {
        if (!isPidAlive(state.pid)) {
          state.status = 'failed';
          state.finishedAt = new Date().toISOString();
          state.error = state.error || 'Deployment worker exited unexpectedly.';
          fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
        }
      } else if (pastGrace) {
        state.status = 'failed';
        state.finishedAt = new Date().toISOString();
        state.error = 'Deployment worker failed to start within grace period.';
        fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
      }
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
  if (!fs.existsSync(/*turbopackIgnore: true*/ logFile)) return '';
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ logFile, 'utf8');
    const lines = raw.split(/\r?\n/);
    if (lines.length <= maxLines) return raw;
    return lines.slice(-maxLines).join('\n');
  } catch {
    return '';
  }
}

function buildWorkerEnv() {
  const env = { ...process.env };
  // Strip PM2 instance-specific vars so the detached worker & child npm/pm2
  // commands are not tied to the running app's PM2 slot or PORT.
  for (const key of ['pm_id', 'NODE_APP_INSTANCE', 'PORT', 'name', 'exec_mode']) {
    delete env[key];
  }
  const nodeBinDir = path.dirname(process.execPath);
  const currentPath = env.PATH || env.Path || '';
  if (!currentPath.split(path.delimiter).includes(nodeBinDir)) {
    env.PATH = currentPath ? `${nodeBinDir}${path.delimiter}${currentPath}` : nodeBinDir;
  }
  return env;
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
  const outFd = fs.openSync(/*turbopackIgnore: true*/ logFile, 'a');
  const workerEnv = buildWorkerEnv();

  try {
    const isLinux = process.platform === 'linux';
    const cmd = isLinux && fs.existsSync('/usr/bin/setsid') ? '/usr/bin/setsid' : process.execPath;
    const args =
      cmd === '/usr/bin/setsid'
        ? ['-f', process.execPath, workerPath, `--mode=${mode}`, `--run=${runId}`]
        : [workerPath, `--mode=${mode}`, `--run=${runId}`];

    const child = spawn(cmd, args, {
      cwd: rootDir,
      detached: true,
      stdio: ['ignore', outFd, outFd],
      env: workerEnv,
    });

    // When not using setsid -f, record child.pid immediately;
    // when using setsid -f, the worker itself writes its real PID on startup.
    if (cmd !== '/usr/bin/setsid' && child.pid) {
      initialState.pid = child.pid;
      fs.writeFileSync(stateFile, JSON.stringify(initialState, null, 2), 'utf8');
    }

    child.unref();
  } finally {
    fs.closeSync(outFd);
  }

  return initialState;
}
