import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

const authCookiePattern = /^sb-.+-auth-token(?:\\.\\d+)?$/;
const authCodeVerifierPattern = /^sb-.+-auth-token-code-verifier$/;

export async function POST(request: NextRequest) {
  const cookieStore = await cookies();

  // Authentication cleanup must not depend on an activity-log insert. The
  // previous Server Action awaited telemetry before signOut, so a slow
  // customer_activity_events request could make Logout appear unresponsive.
  if (isServerSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) {
        console.error('[auth:sign-out] Supabase sign-out failed', {
          status: error.status ?? 'unknown',
        });
      }
    } catch {
      console.error('[auth:sign-out] Supabase sign-out request failed');
    }
  }

  // Always clear the browser's local session, even when Supabase is
  // temporarily unavailable. This prevents stale cookies from keeping the
  // customer UI authenticated after the logout request.
  for (const { name } of cookieStore.getAll()) {
    if (authCookiePattern.test(name) || authCodeVerifierPattern.test(name)) {
      cookieStore.set(name, '', {
        path: '/',
        maxAge: 0,
        expires: new Date(0),
      });
    }
  }

  return NextResponse.redirect(new URL('/login?logged_out=1', request.url), 303);
}
