const REDACT_KEYS = new Set([
  'password',
  'token',
  'secret',
  'apikey',
  'api_key',
  'authorization',
  'cookie',
  'otp',
  'code',
]);

function redactObject(obj, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 4) return obj;
  if (Array.isArray(obj)) return obj.map((item) => redactObject(item, depth + 1));

  const out = {};
  for (const [key, val] of Object.entries(obj)) {
    if (REDACT_KEYS.has(key.toLowerCase())) {
      out[key] = '[REDACTED]';
    } else if (val && typeof val === 'object') {
      out[key] = redactObject(val, depth + 1);
    } else {
      out[key] = val;
    }
  }
  return out;
}

function writeLog(level, message, meta = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    message,
    ...redactObject(meta),
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

/**
 * Optional error reporting hook for Sentry if SENTRY_DSN is configured.
 * Uses Sentry's envelope HTTP API to avoid heavy SDK bundle overhead.
 */
async function reportErrorToSentry(error, context = {}) {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;

  try {
    const parsed = new URL(dsn);
    const projectId = parsed.pathname.replace('/', '');
    const publicKey = parsed.username;
    const endpoint = `${parsed.protocol}//${parsed.host}/api/${projectId}/store/`;

    await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=quizai/6.0.0`,
      },
      body: JSON.stringify({
        event_id: crypto.randomUUID().replace(/-/g, ''),
        timestamp: Math.floor(Date.now() / 1000),
        platform: 'javascript',
        level: 'error',
        environment: process.env.NODE_ENV || 'development',
        exception: {
          values: [
            {
              type: error?.name || 'Error',
              value: error?.message || String(error),
            },
          ],
        },
        extra: redactObject(context),
      }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // Monitoring must never break application requests
  }
}

export const logger = {
  info: (msg, meta) => writeLog('info', msg, meta),
  warn: (msg, meta) => writeLog('warn', msg, meta),
  error: (msg, meta) => writeLog('error', msg, meta),
  captureException: (error, context) => {
    writeLog('error', error?.message || 'Captured exception', {
      name: error?.name,
      ...context,
    });
    void reportErrorToSentry(error, context);
  },
};

export default logger;
