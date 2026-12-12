import 'server-only';

import { validatePasswordPolicy, type PasswordPolicyFailure } from './password-policy';
import { isPasswordPwned, PasswordScreeningUnavailableError } from './hibp-password-screening';

export type PasswordSecurityResult =
  | { allowed: true }
  | { allowed: false; reason: PasswordPolicyFailure | 'pwned' | 'screening_unavailable' };

/**
 * Server-only orchestration for new-password mutations. This is intentionally
 * not wired to signup/reset actions in Group B; Group C owns those call sites.
 */
export async function checkNewPassword(password: string): Promise<PasswordSecurityResult> {
  const policy = validatePasswordPolicy(password);
  if (!policy.valid) return { allowed: false, reason: policy.reason };

  try {
    if (await isPasswordPwned(password)) return { allowed: false, reason: 'pwned' };
    return { allowed: true };
  } catch (error) {
    if (error instanceof PasswordScreeningUnavailableError) {
      return { allowed: false, reason: 'screening_unavailable' };
    }
    // Unexpected implementation/runtime errors also fail closed.
    return { allowed: false, reason: 'screening_unavailable' };
  }
}
