import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const DEPLOY_COOKIE_NAME = 'quizai_deploy_session';
const SESSION_TTL_SEC = 60 * 60 * 8; // 8 hours

export function getDeploySecret() {
  const secret = String(process.env.DEPLOY_SECRET || '').trim();
  return secret.length >= 16 ? secret : '';
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

export function verifyDeploySecretValue(candidate) {
  const expected = getDeploySecret();
  if (!expected || typeof candidate !== 'string' || !candidate) {
    return false;
  }
  return crypto.timingSafeEqual(sha256(candidate.trim()), sha256(expected));
}

function signPayload(payloadB64, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
}

export function createDeploySessionToken() {
  const secret = getDeploySecret();
  if (!secret) {
    throw new Error('DEPLOY_SECRET is not configured.');
  }
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const payloadB64 = Buffer.from(JSON.stringify({ exp }), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

export function verifyDeploySessionToken(token) {
  const secret = getDeploySecret();
  if (!secret || typeof token !== 'string' || !token.includes('.')) {
    return false;
  }
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return false;

  const expectedSig = signPayload(payloadB64, secret);
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed?.exp || Number(parsed.exp) < Math.floor(Date.now() / 1000)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function isDeployRequestAuthorized(req) {
  const secret = getDeploySecret();
  if (!secret) return { configured: false, authorized: false };

  const headerSecret =
    req?.headers?.get?.('x-deploy-secret') ||
    (req?.headers?.get?.('authorization')?.startsWith('Bearer ')
      ? req.headers.get('authorization').slice(7)
      : '');
  if (headerSecret && verifyDeploySecretValue(headerSecret)) {
    return { configured: true, authorized: true };
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(DEPLOY_COOKIE_NAME)?.value;
  if (token && verifyDeploySessionToken(token)) {
    return { configured: true, authorized: true };
  }

  return { configured: true, authorized: false };
}

export function getDeployCookieOptions(maxAge = SESSION_TTL_SEC) {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}
