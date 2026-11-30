import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import connectDb from '@/lib/db';
import { getResolvedAiStatus } from '@/lib/ai';

export async function GET() {
  const startedAt = Date.now();
  let dbStatus = 'down';

  try {
    await connectDb();
    dbStatus = mongoose.connection.readyState === 1 ? 'ok' : 'connecting';
  } catch {
    dbStatus = 'error';
  }

  let aiSummary = { configuredModels: 0, activeModels: 0 };
  try {
    const aiCfg = getResolvedAiStatus();
    aiSummary = {
      configuredModels: aiCfg.fullChain.length,
      activeModels: aiCfg.activeChain.length,
      providers: aiCfg.keys,
    };
  } catch {
    // Non-fatal in health check
  }

  const healthy = dbStatus === 'ok';
  return NextResponse.json(
    {
      success: healthy,
      status: healthy ? 'healthy' : 'degraded',
      db: dbStatus,
      ai: aiSummary,
      uptimeSec: Math.round(process.uptime()),
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 }
  );
}
