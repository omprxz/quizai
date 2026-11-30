const globalForRateLimit = globalThis;
if (!globalForRateLimit.__quizaiRateLimitStore) {
  globalForRateLimit.__quizaiRateLimitStore = new Map();
}

function getUpstashConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return { url: url.replace(/\/$/, ''), token };
  return null;
}

async function upstashIncr(key, windowSec) {
  const cfg = getUpstashConfig();
  if (!cfg) return null;

  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, windowSec, 'NX'],
      ]),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const count = Number(data?.[0]?.result ?? 1);
    return count;
  } catch {
    return null;
  }
}

function memoryIncr(key, windowMs) {
  const store = globalForRateLimit.__quizaiRateLimitStore;
  const now = Date.now();
  const entry = store.get(key);

  if (!entry || entry.resetAt <= now) {
    const next = { count: 1, resetAt: now + windowMs };
    store.set(key, next);
    // Periodic cleanup if map grows
    if (store.size > 5000) {
      for (const [k, v] of store.entries()) {
        if (v.resetAt <= now) store.delete(k);
      }
    }
    return { count: 1, resetAt: next.resetAt };
  }

  entry.count += 1;
  return entry;
}

/**
 * Sliding/fixed-window rate limiter supporting Upstash Redis REST with automatic
 * in-memory fallback for local development & tests.
 */
export async function checkRateLimit({ key, limit, windowSec }) {
  if (process.env.DISABLE_RATE_LIMIT === 'true') {
    return { allowed: true, remaining: limit, resetAt: Date.now() + windowSec * 1000 };
  }

  const fullKey = `rl:${key}`;
  const upstashCount = await upstashIncr(fullKey, windowSec);
  if (upstashCount !== null) {
    return {
      allowed: upstashCount <= limit,
      remaining: Math.max(0, limit - upstashCount),
      resetAt: Date.now() + windowSec * 1000,
    };
  }

  const mem = memoryIncr(fullKey, windowSec * 1000);
  return {
    allowed: mem.count <= limit,
    remaining: Math.max(0, limit - mem.count),
    resetAt: mem.resetAt,
  };
}

export function getClientIp(req) {
  const fwd = req?.headers?.get?.('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  const realIp = req?.headers?.get?.('x-real-ip');
  if (realIp) return realIp.trim();
  return '127.0.0.1';
}

export function clearRateLimitStore() {
  globalForRateLimit.__quizaiRateLimitStore.clear();
}
