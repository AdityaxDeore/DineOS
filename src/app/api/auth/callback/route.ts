import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { PIN_SESSION_COOKIE } from '@/lib/auth/session';
import { getAppOrigin } from '@/lib/http/origin';
import { createServerClient } from '@/lib/supabase/server';
import { resolvePostLoginDestination, revokePinSessionByCookie } from '@/services/auth';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = getAppOrigin(request);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next');

  const supabase = await createServerClient();
  if (!supabase || !code) {
    return NextResponse.redirect(new URL('/login?error=auth_callback_failed', origin));
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return NextResponse.redirect(new URL('/login?error=auth_callback_failed', origin));
  }

  const cookieStore = await cookies();
  await revokePinSessionByCookie(cookieStore.get(PIN_SESSION_COOKIE)?.value);

  if (next && next.startsWith('/') && !next.startsWith('//')) {
    return NextResponse.redirect(new URL(next, origin));
  }

  try {
    const dest = await resolvePostLoginDestination(data.user.id);
    return NextResponse.redirect(new URL(dest.redirectTo, origin));
  } catch {
    return NextResponse.redirect(new URL('/login', origin));
  }
}
