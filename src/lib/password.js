const COMMON_PASSWORDS = new Set([
  'password',
  'password123',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'letmein1',
  'welcome1',
  'iloveyou',
  'abc12345',
  'monkey123',
  'football',
  'baseball',
  'sunshine',
  'princess',
  'zaq12wsx',
  'passw0rd',
  'p@ssw0rd',
  'quizai123',
]);

/**
 * Evaluate password strength on a 0..4 scale.
 * Rules for acceptance:
 * - At least 8 characters (max 128)
 * - At least 1 uppercase, 1 lowercase, 1 number, 1 symbol
 * - Not in common-password blocklist
 */
export function evaluatePasswordStrength(password) {
  const pwd = typeof password === 'string' ? password : '';
  const checks = {
    length: pwd.length >= 8 && pwd.length <= 128,
    lower: /[a-z]/.test(pwd),
    upper: /[A-Z]/.test(pwd),
    number: /\d/.test(pwd),
    symbol: /[^A-Za-z0-9]/.test(pwd),
    notCommon: !COMMON_PASSWORDS.has(pwd.toLowerCase()),
  };

  const metCount = [checks.length, checks.lower, checks.upper, checks.number, checks.symbol].filter(
    Boolean
  ).length;

  let score = 0;
  if (!pwd.length) {
    score = 0;
  } else if (!checks.notCommon || pwd.length < 8) {
    score = 1;
  } else if (metCount <= 2) {
    score = 1;
  } else if (metCount === 3) {
    score = 2;
  } else if (metCount === 4) {
    score = 3;
  } else {
    score = pwd.length >= 12 ? 4 : 3;
    if (metCount === 5 && pwd.length >= 8) {
      score = 4;
    }
  }

  const levels = [
    { label: 'Empty', color: 'red', badgeClass: 'bg-error text-error-content', barClass: 'bg-error' },
    { label: 'Weak', color: 'red', badgeClass: 'bg-error text-error-content', barClass: 'bg-error' },
    { label: 'Fair', color: 'orange', badgeClass: 'bg-warning text-warning-content', barClass: 'bg-orange-500' },
    { label: 'Good', color: 'yellow', badgeClass: 'bg-warning text-warning-content', barClass: 'bg-yellow-500' },
    { label: 'Strong', color: 'green', badgeClass: 'bg-success text-success-content', barClass: 'bg-success' },
  ];

  const valid =
    checks.length &&
    checks.lower &&
    checks.upper &&
    checks.number &&
    checks.symbol &&
    checks.notCommon;

  const missing = [];
  if (!checks.length) missing.push('8–128 characters');
  if (!checks.upper) missing.push('an uppercase letter');
  if (!checks.lower) missing.push('a lowercase letter');
  if (!checks.number) missing.push('a number');
  if (!checks.symbol) missing.push('a symbol (!@#$...)');
  if (!checks.notCommon) missing.push('a less common password');

  return {
    score,
    valid,
    checks,
    missing,
    ...levels[score],
  };
}

export function assertStrongPassword(password) {
  const result = evaluatePasswordStrength(password);
  if (!result.valid) {
    return {
      ok: false,
      message: `Password must include ${result.missing.join(', ')}.`,
      result,
    };
  }
  return { ok: true, result };
}
