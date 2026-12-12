import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  hasExpectedAuthUser: vi.fn(),
  checkNewPassword: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));
vi.mock('@/lib/supabase/verify-session', () => ({ hasExpectedAuthUser: mocks.hasExpectedAuthUser }));
vi.mock('@/lib/site-url', () => ({ getPublicSiteUrl: () => 'https://dairybuy.example' }));
vi.mock('@/lib/security/password-security', () => ({ checkNewPassword: mocks.checkNewPassword }));

import { signInAction, signUpAction, requestPasswordResetAction, updatePasswordAction } from './actions';

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

describe('customer password mutation security wiring', () => {
  const auth = {
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    getUser: vi.fn(),
    updateUser: vi.fn(),
    resetPasswordForEmail: vi.fn(),
  };
  const supabase = { auth };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createSupabaseServerClient.mockResolvedValue(supabase);
    mocks.checkNewPassword.mockResolvedValue({ allowed: true });
    mocks.hasExpectedAuthUser.mockResolvedValue(true);
    auth.signUp.mockResolvedValue({ data: { user: { id: 'customer-1' }, session: null }, error: null });
    auth.getUser.mockResolvedValue({ data: { user: { id: 'customer-1' } }, error: null });
    auth.updateUser.mockResolvedValue({ error: null });
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
  });

  it('blocks signup before Supabase Auth when password screening rejects', async () => {
    mocks.checkNewPassword.mockResolvedValue({ allowed: false, reason: 'pwned' });
    const result = await signUpAction({}, form({ full_name: 'Test', email: 'test@example.com', password: 'not-safe-password' }));
    expect(result.error).toContain('known data breaches');
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it('screens signup before creating the Auth user', async () => {
    await signUpAction({}, form({ full_name: 'Test', email: 'test@example.com', password: 'a-strong-password-123' }));
    expect(mocks.checkNewPassword).toHaveBeenCalledWith('a-strong-password-123');
    expect(auth.signUp).toHaveBeenCalledTimes(1);
  });

  it('keeps sign-in compatible and never screens legacy passwords', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { user: { id: 'customer-1' } }, error: null });
    await expect(signInAction({}, form({ email: 'test@example.com', password: 'legacy' }))).rejects.toThrow('REDIRECT:/account');
    expect(mocks.checkNewPassword).not.toHaveBeenCalled();
  });

  it('requires a valid recovery session before screening or updating a password', async () => {
    auth.getUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'expired' } });
    const result = await updatePasswordAction({}, form({ password: 'a-strong-password-123', confirm_password: 'a-strong-password-123' }));
    expect(result.error).toContain('invalid or has expired');
    expect(mocks.checkNewPassword).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('blocks password update when screening rejects and does not mutate Auth', async () => {
    mocks.checkNewPassword.mockResolvedValue({ allowed: false, reason: 'screening_unavailable' });
    const result = await updatePasswordAction({}, form({ password: 'a-strong-password-123', confirm_password: 'a-strong-password-123' }));
    expect(result.error).toContain('temporarily unavailable');
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('screens before updating the password in a valid recovery session', async () => {
    await expect(updatePasswordAction({}, form({ password: 'a-strong-password-123', confirm_password: 'a-strong-password-123' }))).rejects.toThrow('REDIRECT:/login?password_updated=1');
    expect(mocks.checkNewPassword).toHaveBeenCalledWith('a-strong-password-123');
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'a-strong-password-123' });
  });

  it('keeps password-reset request responses generic on provider errors', async () => {
    auth.resetPasswordForEmail.mockResolvedValueOnce({ error: { message: 'unknown email' } });
    const result = await requestPasswordResetAction({}, form({ email: 'unknown@example.com' }));
    expect(result.message).toContain('If an account exists');
    expect(result.message).not.toContain('unknown@example.com');
  });

  it('does not reveal duplicate-account signup errors', async () => {
    auth.signUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { message: 'User already registered' } });
    const result = await signUpAction({}, form({ full_name: 'Test', email: 'test@example.com', password: 'a-strong-password-123' }));
    expect(result.error).toBe('We could not complete your request. Please check your details and try again.');
    expect(result.error).not.toContain('registered');
  });
});
