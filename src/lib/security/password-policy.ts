/**
 * Pure password-policy helpers. Keep these deterministic and free of I/O so
 * both the server-only screening service and unit tests share exact rules.
 */
export const MIN_PASSWORD_CODE_POINTS = 12;
export const MAX_PASSWORD_UTF8_BYTES = 72;

/**
 * A deliberately small, reviewed baseline denylist, not a substitute for
 * breached-password screening. Matching is case-insensitive; passwords are
 * otherwise treated as exact byte strings (no trimming or normalization).
 */
const COMMON_PASSWORDS = new Set([
  'password1234',
  'password12345',
  'password123456',
  'password1234567',
  'password12345678',
  'qwerty123456',
  'qwertyuiop12',
  'letmein123456',
  'welcome123456',
  'admin12345678',
  'iloveyou12345',
  '123456789012',
  '1234567890123',
  '12345678901234',
  'abcdefghijklm',
  'abcdefghijkl',
]);

export type PasswordPolicyFailure = 'too_short' | 'too_long' | 'common_password';

export type PasswordPolicyResult =
  | { valid: true }
  | { valid: false; reason: PasswordPolicyFailure };

/** Counts Unicode code points, not UTF-16 code units or grapheme clusters. */
export function validatePasswordPolicy(password: string): PasswordPolicyResult {
  if ([...password].length < MIN_PASSWORD_CODE_POINTS) {
    return { valid: false, reason: 'too_short' };
  }

  if (new TextEncoder().encode(password).byteLength > MAX_PASSWORD_UTF8_BYTES) {
    return { valid: false, reason: 'too_long' };
  }

  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return { valid: false, reason: 'common_password' };
  }

  return { valid: true };
}
