'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { hasExpectedAuthUser } from '@/lib/supabase/verify-session';
import { getPublicSiteUrl } from '@/lib/site-url';
import { safeAuthRedirectPath } from '@/lib/auth-redirect';
import { checkNewPassword } from '@/lib/security/password-security';

export type AuthState = { error?: string; message?: string };

const genericError = 'We could not complete your request. Please check your details and try again.';

function passwordSecurityError(reason: string): string {
  switch (reason) {
    case 'too_short': return 'Use a password with at least 12 characters.';
    case 'too_long': return 'Your password must be no more than 72 UTF-8 bytes.';
    case 'common_password': return 'Choose a less common password.';
    case 'pwned': return 'This password appears in known data breaches. Please choose a different password.';
    case 'screening_unavailable': return 'Password safety checks are temporarily unavailable. Please try again shortly.';
    default: return genericError;
  }
}

type AuthActivityType = 'sign_in';

async function recordAuthActivity(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  userId: string,
  eventType: AuthActivityType,
) {
  try {
    await supabase.from('customer_activity_events').insert({
      user_id: userId,
      event_type: eventType,
      metadata: { source: 'server_auth_action' },
    });
  } catch {
    // Activity telemetry must never block authentication or sign-out.
  }
}

export async function signInAction(_state: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  const nextPath = safeAuthRedirectPath(String(form.get('next') || ''), '/account');
  if (!email || !password) return { error: 'Email and password are required.' };
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: /invalid login credentials/i.test(error.message) ? 'The email or password is incorrect.' : genericError };
    if (!await hasExpectedAuthUser(supabase.auth, data.user?.id)) return { error: genericError };
    if (data.user?.id) await recordAuthActivity(supabase, data.user.id, 'sign_in');
  } catch (cause) {
    console.error('[auth:sign-in] request failed', {
      name: cause instanceof Error ? cause.name : 'UnknownError',
      message: cause instanceof Error ? cause.message : 'Non-Error exception',
    });
    return { error: 'The sign-in service is temporarily unavailable. Please try again later.' };
  }
  redirect(nextPath);
}

export async function signUpAction(_state: AuthState, form: FormData): Promise<AuthState> {
  const fullName = String(form.get('full_name') || '').trim();
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  const nextPath = safeAuthRedirectPath(String(form.get('next') || ''), '/products');
  if (!fullName || !email || !password) return { error: 'Please complete all required fields.' };
  if (fullName.length > 100) {
    return { error: 'Your name must be 100 characters or fewer.' };
  }
  const passwordCheck = await checkNewPassword(password);
  if (!passwordCheck.allowed) return { error: passwordSecurityError(passwordCheck.reason) };
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: new URL(
          '/auth/callback?next=' + encodeURIComponent(nextPath),
          getPublicSiteUrl(),
        ).toString(),
      },
    });
    if (error) {
      // Keep signup failures indistinguishable to prevent account enumeration.
      return { error: genericError };
    }
    if (!data.session) {
      return {
        message: 'Your account has been created. Please check your inbox and confirm your email address before logging in.',
      };
    }
    if (!await hasExpectedAuthUser(supabase.auth, data.user?.id)) return { error: genericError };
  } catch (cause) {
    console.error('[auth:sign-up] request failed', {
      name: cause instanceof Error ? cause.name : 'UnknownError',
      message: cause instanceof Error ? cause.message : 'Non-Error exception',
    });
    return { error: 'The sign-up service is temporarily unavailable. Please try again later.' };
  }
  redirect(nextPath);
}

export async function requestPasswordResetAction(_state: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  if (!email) return { error: 'Please enter your email address.' };
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: new URL('/auth/callback?next=/reset-password', getPublicSiteUrl()).toString(),
    });
    if (error) {
      console.error('[auth:password-reset-request] request failed', {
        name: 'SupabaseAuthError',
        message: error.message,
      });
    }
  } catch (cause) {
    console.error('[auth:password-reset-request] request failed', {
      name: cause instanceof Error ? cause.name : 'UnknownError',
      message: cause instanceof Error ? cause.message : 'Non-Error exception',
    });
  }
  // Do not reveal whether an email address has an account.
  return { message: 'If an account exists for this email, a password reset link will be sent shortly. Please check your inbox.' };
}

export async function updatePasswordAction(_state: AuthState, form: FormData): Promise<AuthState> {
  const password = String(form.get('password') || '');
  const confirmPassword = String(form.get('confirm_password') || '');
  if (password !== confirmPassword) return { error: 'The passwords do not match.' };
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error: userError } = await supabase.auth.getUser();
    if (userError || !data.user) return { error: 'Your reset link is invalid or has expired. Please request a new one.' };
    const passwordCheck = await checkNewPassword(password);
    if (!passwordCheck.allowed) return { error: passwordSecurityError(passwordCheck.reason) };
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      console.error('[auth:password-update] request failed', { name: 'SupabaseAuthError', message: error.message });
      return { error: 'We could not update your password. Please request a new reset link.' };
    }
  } catch (cause) {
    console.error('[auth:password-update] request failed', {
      name: cause instanceof Error ? cause.name : 'UnknownError',
      message: cause instanceof Error ? cause.message : 'Non-Error exception',
    });
    return { error: 'The password reset service is temporarily unavailable. Please try again later.' };
  }
  redirect('/login?password_updated=1');
}

