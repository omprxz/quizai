#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const rootDir = process.cwd();
const deployDir = path.join(rootDir, '.deploy');
const stateFile = path.join(deployDir, 'state.json');
const logFile = path.join(deployDir, 'deploy.log');

const modeArg = process.argv.find((a) => a.startsWith('--mode='))?.split('=')[1] || 'quick';
const pm2Name = process.env.DEPLOY_PM2_NAME || 'quizai';

// Detach from parent signals so PM2 restarting `quizai` never interrupts this worker
for (const sig of ['SIGHUP', 'SIGTERM', 'SIGINT']) {
  try {
    process.on(sig, () => {});
  } catch {
    // ignore unsupported signals on Windows
  }
}

function appendLog(line) {
  const ts = new Date().toISOString();
  fs.appendFileSync(logFile, `[${ts}] ${line}\n`, 'utf8');
}

function readState() {
  return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
}

function writeState(state) {
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8');
}

function recordWorkerPid() {
  const state = readState();
  state.pid = process.pid;
  writeState(state);
  appendLog(`Detached worker active (PID ${process.pid})`);
}

function updateStep(stepId, stepStatus, nextCurrentStep = null) {
  const state = readState();
  state.steps = state.steps.map((s) => (s.id === stepId ? { ...s, status: stepStatus } : s));
  if (nextCurrentStep !== null) {
    state.currentStep = nextCurrentStep;
    state.steps = state.steps.map((s) =>
      s.id === nextCurrentStep && s.status === 'pending' ? { ...s, status: 'running' } : s
    );
  }
  writeState(state);
}

function failRun(stepId, message) {
  try {
    const s = readState();
    s.status = 'failed';
    s.finishedAt = new Date().toISOString();
    s.error = message;
    s.steps = (s.steps || []).map((st) => {
      if (stepId && st.id === stepId) return { ...st, status: 'failed' };
      if (st.status === 'pending' || st.status === 'running') {
        return { ...st, status: 'skipped' };
      }
      return st;
    });
    s.lastDeployment = {
      runId: s.runId,
      mode: s.mode,
      status: 'failed',
      startedAt: s.startedAt,
      finishedAt: s.finishedAt,
      error: message,
    };
    writeState(s);
  } catch {
    // ignore secondary state write errors
  }
  appendLog(`FAILED${stepId ? ` at ${stepId}` : ''}: ${message}`);
  appendLog('Running application was NOT restarted.');
}

process.on('uncaughtException', (err) => {
  failRun(null, err?.message || 'Uncaught worker exception');
  process.exit(1);
});

process.on('unhandledRejection', (err) => {
  failRun(null, err?.message || String(err) || 'Unhandled worker rejection');
  process.exit(1);
});

function runCommand(cmd, args) {
  return new Promise((resolve) => {
    appendLog(`$ ${cmd} ${args.join(' ')}`);
    const child = spawn(cmd, args, {
      cwd: rootDir,
      shell: false,
      env: process.env,
    });

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8').trimEnd();
      if (text) fs.appendFileSync(logFile, `${text}\n`, 'utf8');
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8').trimEnd();
      if (text) fs.appendFileSync(logFile, `${text}\n`, 'utf8');
    });

    child.on('error', (err) => {
      appendLog(`ERROR spawning ${cmd}: ${err.message}`);
      resolve(1);
    });

    child.on('close', (code) => {
      resolve(code ?? 1);
    });
  });
}

async function main() {
  recordWorkerPid();
  const state = readState();
  const isWin = process.platform === 'win32';
  const npmCmd = isWin ? 'npm.cmd' : 'npm';
  const pm2Cmd = isWin ? 'pm2.cmd' : 'pm2';

  // 1. git pull origin main
  updateStep('git_pull', 'running', 'git_pull');
  if ((await runCommand('git', ['pull', 'origin', 'main'])) !== 0) {
    failRun('git_pull', 'git pull origin main failed.');
    process.exit(1);
  }
  updateStep('git_pull', 'done', modeArg === 'full' ? 'npm_install' : 'npm_build');

  // 2. Full Deploy: npm install -> auto-retry with npm install --force if it fails
  if (modeArg === 'full') {
    const installCode = await runCommand(npmCmd, ['install']);
    if (installCode !== 0) {
      appendLog('npm install failed; retrying with npm install --force...');
      const forceCode = await runCommand(npmCmd, ['install', '--force']);
      if (forceCode !== 0) {
        failRun('npm_install', 'npm install and npm install --force both failed.');
        process.exit(1);
      }
    }
    updateStep('npm_install', 'done', 'npm_build');
  }

  // 3. npm run build (NEVER restart PM2 if build fails)
  if ((await runCommand(npmCmd, ['run', 'build'])) !== 0) {
    failRun('npm_build', 'npm run build failed. Running app was not restarted.');
    process.exit(1);
  }
  updateStep('npm_build', 'done', 'pm2_restart');

  // 4. pm2 restart quizai --update-env
  if ((await runCommand(pm2Cmd, ['restart', pm2Name, '--update-env'])) !== 0) {
    failRun('pm2_restart', `pm2 restart ${pm2Name} failed.`);
    process.exit(1);
  }
  updateStep('pm2_restart', 'done', 'pm2_save');

  // 5. pm2 save
  if ((await runCommand(pm2Cmd, ['save'])) !== 0) {
    failRun('pm2_save', 'pm2 save failed.');
    process.exit(1);
  }
  updateStep('pm2_save', 'done', null);

  const doneState = readState();
  doneState.status = 'success';
  doneState.currentStep = null;
  doneState.finishedAt = new Date().toISOString();
  doneState.error = null;
  doneState.lastDeployment = {
    runId: doneState.runId,
    mode: doneState.mode,
    status: 'success',
    startedAt: doneState.startedAt,
    finishedAt: doneState.finishedAt,
    error: null,
  };
  writeState(doneState);
  appendLog(`Deployment ${state.runId} (${modeArg}) completed successfully.`);
}

main().catch((err) => {
  failRun(null, err?.message || 'Unhandled worker error');
  process.exit(1);
});
