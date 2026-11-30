#!/usr/bin/env node
import dotenv from 'dotenv';
import path from 'node:path';
import { pingAiChain } from '../src/lib/ai/index.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function main() {
  console.log('Pinging AI chain in priority order...');
  try {
    const res = await pingAiChain(process.env);
    console.log(`Success! Answered by ${res.meta.provider}:${res.meta.model}`);
    console.log('Response:', JSON.stringify(res.data));
    console.log('Attempts:');
    res.meta.attempts.forEach((a, idx) => {
      console.log(
        `  ${idx + 1}. ${a.provider}:${a.model} -> ${a.status || a.errorClass} (${a.durationMs}ms)`
      );
    });
  } catch (err) {
    console.error('AI ping failed:', err.message);
    if (Array.isArray(err.attempts)) {
      console.error('Attempts:');
      err.attempts.forEach((a, idx) => {
        console.error(
          `  ${idx + 1}. ${a.provider}:${a.model} -> ${a.errorClass} (${a.durationMs}ms)`
        );
      });
    }
    process.exit(1);
  }
}

main();
