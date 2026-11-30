#!/usr/bin/env node
import dotenv from 'dotenv';
import path from 'node:path';
import { resolveAiConfig } from '../src/lib/ai/config.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

try {
  const cfg = resolveAiConfig(process.env, { allowEmpty: true, logMissing: false });

  console.log('=== QuizAI Resolved AI Model Chain ===');
  console.log(`Default provider : ${cfg.defaultProvider}`);
  console.log(`Temperature      : ${cfg.temperature}`);
  console.log(`Max output tokens: ${cfg.maxOutputTokens}`);
  console.log(`Timeout (ms)     : ${cfg.requestTimeoutMs}`);
  console.log(`Retries / model  : ${cfg.maxRetriesPerModel}`);
  console.log(`Cooldown (s)     : ${cfg.cooldownSeconds}`);
  console.log('');
  console.log('Provider API keys:');
  console.log(
    `  - openrouter: ${cfg.keys.openrouter ? `AVAILABLE (${cfg.keyCounts.openrouter} key(s) rotating)` : 'MISSING'}`
  );
  console.log(
    `  - gemini    : ${cfg.keys.gemini ? `AVAILABLE (${cfg.keyCounts.gemini} key(s) rotating)` : 'MISSING'}`
  );
  console.log('');

  if (cfg.fullChain.length === 0) {
    console.log('Warning: No AI models configured. Set AI_MODELS or OPENROUTER_MODELS / GEMINI_MODELS.');
  } else {
    console.log('Priority chain:');
    cfg.fullChain.forEach((item, index) => {
      console.log(
        `  ${index + 1}. ${item.id}  [${item.available ? 'ACTIVE' : 'SKIPPED - NO KEY'}]`
      );
    });
  }

  if (cfg.warnings.length > 0) {
    console.log('\nWarnings:');
    cfg.warnings.forEach((w) => console.log(`  ! ${w}`));
  }
} catch (err) {
  console.error('AI configuration error:', err.message);
  process.exit(1);
}
