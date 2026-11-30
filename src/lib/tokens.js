import crypto from 'node:crypto';

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function generateOpaqueToken(bytes = 32) {
  const raw = crypto.randomBytes(bytes).toString('hex');
  return { raw, hash: hashToken(raw) };
}

export function generateNumericOtp(digits = 6) {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits - 1;
  const raw = String(crypto.randomInt(min, max + 1));
  return { raw, hash: hashToken(raw) };
}

export function timingSafeHashEquals(rawToken, storedHash) {
  if (!rawToken || !storedHash) return false;
  const candidate = hashToken(rawToken);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(String(storedHash), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
