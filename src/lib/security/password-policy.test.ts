import { describe, expect, it } from 'vitest';
import {
  MAX_PASSWORD_UTF8_BYTES,
  MIN_PASSWORD_CODE_POINTS,
  validatePasswordPolicy,
} from './password-policy';

describe('validatePasswordPolicy', () => {
  it('requires at least 12 Unicode code points', () => {
    expect(MIN_PASSWORD_CODE_POINTS).toBe(12);
    expect(validatePasswordPolicy('Abcdefghij1')).toEqual({ valid: false, reason: 'too_short' });
    expect(validatePasswordPolicy('Abcdefghij12')).toEqual({ valid: true });
    expect(validatePasswordPolicy('😀'.repeat(12))).toEqual({ valid: true });
  });

  it('enforces the Supabase bcrypt limit by UTF-8 byte length', () => {
    expect(MAX_PASSWORD_UTF8_BYTES).toBe(72);
    expect(validatePasswordPolicy('a'.repeat(72))).toEqual({ valid: true });
    expect(validatePasswordPolicy('a'.repeat(73))).toEqual({ valid: false, reason: 'too_long' });
    expect(validatePasswordPolicy('😀'.repeat(18))).toEqual({ valid: true });
    expect(validatePasswordPolicy('😀'.repeat(19))).toEqual({ valid: false, reason: 'too_long' });
  });

  it('rejects exact common-password matches case-insensitively', () => {
    expect(validatePasswordPolicy('Password123456')).toEqual({
      valid: false,
      reason: 'common_password',
    });
    expect(validatePasswordPolicy('PASSWORD123456')).toEqual({
      valid: false,
      reason: 'common_password',
    });
  });

  it('does not trim or normalize password bytes implicitly', () => {
    expect(validatePasswordPolicy(' Password123456 ')).toEqual({ valid: true });
    expect(validatePasswordPolicy('A'.repeat(12))).toEqual({ valid: true });
  });
});
