import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from '@/lib/supabase/server';

const authCookiePattern = /^sb-.+-auth-token(?:\.\d+)?$/;
const authCodeVerifierPattern = /^sb-.+-auth-token-code-verifier$/;

export async function POST() {
  const cookieStore = await cookies();
  const sessionCookieNames = cookieStore.getAll()
    .map(({ name }) => name)
    .filter((name) => authCookiePattern.test(name) || authCodeVerifierPattern.test(name));

  // Keep logout independent from the mobile menu's React state: the old
  // button closed and unmounted its own form on click before submission.
  // Do not put awaited activity telemetry in this critical path.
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

  // Apply cookie expiry to the exact redirect response that the browser
  // receives; this avoids relying on implicit cookie propagation when a
  // Route Handler returns a newly constructed redirect response.
  // A relative Location preserves the exact browser origin behind Hostinger
  // and local reverse proxies; absolute request.url hosts can differ from the
  // public host and make the post-logout browser request lose its cookie scope.
  const response = new NextResponse(null, {
    status: 303,
    headers: {
      Location: '/login?logged_out=1',
      'Cache-Control': 'no-store',
    },
  });
  for (const name of sessionCookieNames) {
    response.cookies.set(name, '', {
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    });
  }
  return response;
}
