import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  verifyDeploySecretValue,
  createDeploySessionToken,
  verifyDeploySessionToken,
} from '@/lib/deployAuth';
import { DEPLOY_MODES, readDeployState, startDeployment } from '@/lib/deploy';

describe('Deploy Auth & Runner Safety', () => {
  const originalSecret = process.env.DEPLOY_SECRET;

  beforeEach(() => {
    process.env.DEPLOY_SECRET = 'super-secure-deploy-secret-32chars';
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.DEPLOY_SECRET;
    } else {
      process.env.DEPLOY_SECRET = originalSecret;
    }
  });

  it('validates DEPLOY_SECRET in constant time and signs/verifies session tokens', () => {
    expect(verifyDeploySecretValue('super-secure-deploy-secret-32chars')).toBe(true);
    expect(verifyDeploySecretValue('wrong-secret')).toBe(false);

    const token = createDeploySessionToken();
    expect(verifyDeploySessionToken(token)).toBe(true);
    expect(verifyDeploySessionToken(`${token}tampered`)).toBe(false);
  });

  it('rejects empty or missing DEPLOY_SECRET and accepts short secrets', () => {
    process.env.DEPLOY_SECRET = 'a';
    expect(verifyDeploySecretValue('a')).toBe(true);
    expect(verifyDeploySecretValue('b')).toBe(false);

    process.env.DEPLOY_SECRET = '';
    expect(verifyDeploySecretValue('a')).toBe(false);
    expect(() => createDeploySessionToken()).toThrow(/DEPLOY_SECRET/);
  });

  it('defines strict whitelisted Quick and Full deploy modes and prevents concurrent deploys', () => {
    expect(DEPLOY_MODES.quick.steps.map((s) => s.id)).toEqual([
      'git_stash',
      'git_pull',
      'npm_build',
      'pm2_save',
      'pm2_restart',
    ]);
    expect(DEPLOY_MODES.full.steps.map((s) => s.id)).toEqual([
      'git_stash',
      'git_pull',
      'npm_install',
      'npm_build',
      'pm2_save',
      'pm2_restart',
    ]);

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'quizai-deploy-test-'));
    try {
      const deployDir = path.join(tmpRoot, '.deploy');
      fs.mkdirSync(deployDir, { recursive: true });
      // Simulate an active deployment owned by current live process PID
      fs.writeFileSync(
        path.join(deployDir, 'state.json'),
        JSON.stringify({
          status: 'running',
          runId: 'test1234',
          mode: 'quick',
          pid: process.pid,
          steps: [],
        })
      );

      expect(readDeployState(tmpRoot).status).toBe('running');
      expect(() => startDeployment('quick', tmpRoot)).toThrow(/already in progress/i);

      // Should allow startup grace when pid is not yet recorded within 5s
      fs.writeFileSync(
        path.join(deployDir, 'state.json'),
        JSON.stringify({
          status: 'running',
          runId: 'grace123',
          mode: 'quick',
          pid: null,
          startedAt: new Date().toISOString(),
          steps: [],
        })
      );
      expect(readDeployState(tmpRoot).status).toBe('running');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
