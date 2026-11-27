import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import { hasExpectedAuthUser } from '@/lib/supabase/verify-session';
import { getPublicSiteUrl } from '@/lib/site-url';

function safePath(value: string | null) {
  return value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : '/account';
}

export async function GET(request: NextRequest) {
  if (!isServerSupabaseConfigured()) {
    return NextResponse.redirect(new URL('/login?error=configuration', request.url));
  }
  const code = request.nextUrl.searchParams.get('code');
  if (!code) return NextResponse.redirect(new URL('/login?error=confirmation', request.url));
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !await hasExpectedAuthUser(supabase.auth, data.user?.id)) {
    return NextResponse.redirect(new URL('/login?error=confirmation', request.url));
  }

  // Use the deployment's configured canonical origin so staging auth callbacks
  // return to staging instead of sending users to the production domain.
  try {
    await supabase.from('customer_activity_events').insert({
      user_id: data.user.id,
      event_type: 'auth_callback_completed',
      metadata: { source: 'email_auth_callback' },
    });
  } catch {
    // Authentication callback success must not depend on optional telemetry.
  }

  const redirectOrigin = getPublicSiteUrl();
  return NextResponse.redirect(new URL(safePath(request.nextUrl.searchParams.get('next')), redirectOrigin));
}
