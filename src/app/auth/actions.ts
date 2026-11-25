'use server';

import { redirect } from 'next/navigation';
import { createSupabaseServerClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import { hasExpectedAuthUser } from '@/lib/supabase/verify-session';

export type AuthState = { error?: string; message?: string };

const genericError = 'We could not complete your request. Please check your details and try again.';
const siteUrl = () => {
  if (process.env.NODE_ENV === 'production' && !process.env['PLAYWRIGHT_BASE_URL']) {
    return 'https://dairybuy.com';
  }
  return (process.env['NEXT_PUBLIC_SITE_URL'] || process.env['PLAYWRIGHT_BASE_URL'] || 'http://localhost:3000').replace(/\/+$/, '');
};

export async function signInAction(_state: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!email || !password) return { error: 'Email and password are required.' };
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: /invalid login credentials/i.test(error.message) ? 'The email or password is incorrect.' : genericError };
    if (!await hasExpectedAuthUser(supabase.auth, data.user?.id)) return { error: genericError };
  } catch {
    return { error: 'The sign-in service is not configured correctly. Please try again later.' };
  }
  redirect('/account');
}

export async function signUpAction(_state: AuthState, form: FormData): Promise<AuthState> {
  const fullName = String(form.get('full_name') || '').trim();
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!fullName || !email || !password) return { error: 'Please complete all required fields.' };
  if (fullName.length > 100 || password.length < 8) {
    return { error: 'Your name must be 100 characters or fewer, and your password must contain at least 8 characters.' };
  }
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: new URL('/auth/callback?next=/account', siteUrl()).toString(),
      },
    });
    if (error) {
      return {
        error: /already registered/i.test(error.message)
          ? 'This email address is already registered. Please log in instead.'
          : genericError,
      };
    }
    if (!data.session) {
      return {
        message: 'Your account has been created. Please check your inbox and confirm your email address before logging in.',
      };
    }
    if (!await hasExpectedAuthUser(supabase.auth, data.user?.id)) return { error: genericError };
  } catch {
    return { error: 'The sign-up service is not configured correctly. Please try again later.' };
  }
  redirect('/account');
}

export async function signOutAction() {
  if (isServerSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  redirect('/login');
}
