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

function runCommand(cmd, args, { timeoutMs = 300000 } = {}) {
  return new Promise((resolve) => {
    appendLog(`$ ${cmd} ${args.join(' ')}`);
    const child = spawn(cmd, args, {
      cwd: rootDir,
      shell: false,
      env: process.env,
    });

    let settled = false;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(code);
    };

    const timer = setTimeout(() => {
      appendLog(`TIMEOUT after ${Math.round(timeoutMs / 1000)}s running ${cmd} ${args.join(' ')}`);
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        finish(124);
      }, 2000).unref();
    }, timeoutMs);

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
      finish(1);
    });

    child.on('close', (code) => {
      finish(code ?? 1);
    });
  });
}

function triggerDetachedPm2Restart(pm2Cmd, name) {
  return new Promise((resolve) => {
    const outFd = fs.openSync(logFile, 'a');
    appendLog(`$ ${pm2Cmd} restart ${name} --update-env (detached)`);

    let settled = false;
    const child = spawn(pm2Cmd, ['restart', name, '--update-env'], {
      cwd: rootDir,
      detached: true,
      shell: false,
      stdio: ['ignore', outFd, outFd],
      env: process.env,
    });

    const cleanupFd = () => {
      try {
        fs.closeSync(outFd);
      } catch {
        // ignore
      }
    };

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanupFd();
      resolve({ ok: false, error: err?.message || 'Failed to spawn pm2 restart' });
    });

    child.on('exit', (code) => {
      if (settled) return;
      settled = true;
      cleanupFd();
      if (code && code !== 0) {
        resolve({ ok: false, error: `pm2 restart exited with code ${code}` });
      } else {
        resolve({ ok: true });
      }
    });

    // Do not wait indefinitely for PM2 restart to finish; unref after brief spawn check
    setTimeout(() => {
      if (settled) return;
      settled = true;
      child.unref();
      cleanupFd();
      resolve({ ok: true, detached: true });
    }, 500).unref();
  });
}

async function main() {
  recordWorkerPid();
  const state = readState();
  const isWin = process.platform === 'win32';
  const npmCmd = isWin ? 'npm.cmd' : 'npm';
  const pm2Cmd = isWin ? 'pm2.cmd' : 'pm2';

  // 1. git stash local changes before pulling
  updateStep('git_stash', 'running', 'git_stash');
  const stashTag = `deploy-${state?.runId || Date.now()}`;
  if (
    (await runCommand('git', ['stash', 'push', '-u', '-m', stashTag], {
      timeoutMs: 30000,
    })) !== 0
  ) {
    failRun('git_stash', 'git stash failed.');
    process.exit(1);
  }
  updateStep('git_stash', 'done', 'git_pull');

  // 2. git pull origin main
  updateStep('git_pull', 'running', 'git_pull');
  if ((await runCommand('git', ['pull', 'origin', 'main'], { timeoutMs: 60000 })) !== 0) {
    failRun('git_pull', 'git pull origin main failed.');
    process.exit(1);
  }
  updateStep('git_pull', 'done', modeArg === 'full' ? 'npm_install' : 'npm_build');

  // 3. Full Deploy: npm install -> auto-retry with npm install --force if it fails
  if (modeArg === 'full') {
    const installCode = await runCommand(npmCmd, ['install', '--include=dev'], {
      timeoutMs: 300000,
    });
    if (installCode !== 0) {
      appendLog('npm install failed; retrying with npm install --force...');
      const forceCode = await runCommand(npmCmd, ['install', '--force', '--include=dev'], {
        timeoutMs: 300000,
      });
      if (forceCode !== 0) {
        failRun('npm_install', 'npm install and npm install --force both failed.');
        process.exit(1);
      }
    }
    updateStep('npm_install', 'done', 'npm_build');
  }

  // 3. npm run build (NEVER restart PM2 if build fails)
  if ((await runCommand(npmCmd, ['run', 'build'], { timeoutMs: 300000 })) !== 0) {
    failRun('npm_build', 'npm run build failed. Running app was not restarted.');
    process.exit(1);
  }
  updateStep('npm_build', 'done', 'pm2_save');

  // 4. pm2 save (bounded timeout; run before detached restart so state is persisted cleanly)
  if ((await runCommand(pm2Cmd, ['save'], { timeoutMs: 15000 })) !== 0) {
    failRun('pm2_save', 'pm2 save failed.');
    process.exit(1);
  }
  updateStep('pm2_save', 'done', 'pm2_restart');

  // 5. Persist final deployment state BEFORE triggering non-blocking PM2 restart
  //    so the dashboard recovers final status immediately once Next.js reconnects.
  const preRestartState = readState();
  const finishedAt = new Date().toISOString();
  preRestartState.status = 'success';
  preRestartState.currentStep = null;
  preRestartState.finishedAt = finishedAt;
  preRestartState.error = null;
  preRestartState.steps = preRestartState.steps.map((s) =>
    s.id === 'pm2_restart' || s.id === 'pm2_save' ? { ...s, status: 'done' } : s
  );
  preRestartState.lastDeployment = {
    runId: preRestartState.runId,
    mode: preRestartState.mode,
    status: 'success',
    startedAt: preRestartState.startedAt,
    finishedAt,
    error: null,
  };
  writeState(preRestartState);

  // 6. Trigger PM2 restart in detached/non-blocking mode
  const restartRes = await triggerDetachedPm2Restart(pm2Cmd, pm2Name);
  if (!restartRes.ok) {
    failRun('pm2_restart', restartRes.error);
    process.exit(1);
  }

  appendLog(`Deployment ${state.runId} (${modeArg}) succeeded; PM2 restart dispatched.`);
}

main().catch((err) => {
  failRun(null, err?.message || 'Unhandled worker error');
  process.exit(1);
});
