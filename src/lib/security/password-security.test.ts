import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const screening = vi.hoisted(() => ({
  isPasswordPwned: vi.fn(),
  PasswordScreeningUnavailableError: class PasswordScreeningUnavailableError extends Error {},
}));

vi.mock('./hibp-password-screening', () => screening);

import { checkNewPassword } from './password-security';

describe('checkNewPassword', () => {
  beforeEach(() => {
    screening.isPasswordPwned.mockReset();
    screening.isPasswordPwned.mockResolvedValue(false);
  });

  it('rejects local policy failures without calling HIBP', async () => {
    await expect(checkNewPassword('short')).resolves.toEqual({
      allowed: false,
      reason: 'too_short',
    });
    await expect(checkNewPassword('Password123456')).resolves.toEqual({
      allowed: false,
      reason: 'common_password',
    });
    expect(screening.isPasswordPwned).not.toHaveBeenCalled();
  });

  it('allows a compliant password only after a clean HIBP result', async () => {
    await expect(checkNewPassword('A sufficiently long passphrase')).resolves.toEqual({
      allowed: true,
    });
    expect(screening.isPasswordPwned).toHaveBeenCalledWith('A sufficiently long passphrase');
  });

  it('rejects a password found in the compromised corpus', async () => {
    screening.isPasswordPwned.mockResolvedValue(true);
    await expect(checkNewPassword('A sufficiently long passphrase')).resolves.toEqual({
      allowed: false,
      reason: 'pwned',
    });
  });

  it('fails closed when screening is unavailable', async () => {
    screening.isPasswordPwned.mockRejectedValue(
      new screening.PasswordScreeningUnavailableError(),
    );
    await expect(checkNewPassword('A sufficiently long passphrase')).resolves.toEqual({
      allowed: false,
      reason: 'screening_unavailable',
    });
  });

  it('fails closed on unexpected screening errors', async () => {
    screening.isPasswordPwned.mockRejectedValue(new Error('internal detail'));
    await expect(checkNewPassword('A sufficiently long passphrase')).resolves.toEqual({
      allowed: false,
      reason: 'screening_unavailable',
    });
  });
});
