import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  clearActiveRestaurantCookie,
  PIN_SESSION_COOKIE,
} from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { createServerClient } from '@/lib/supabase/server';
import { revokePinSessionByCookie } from '@/services/auth';

export async function POST() {
  try {
    const cookieStore = await cookies();
    const rawPin = cookieStore.get(PIN_SESSION_COOKIE)?.value;
    await revokePinSessionByCookie(rawPin);

    const supabase = await createServerClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    await clearActiveRestaurantCookie();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
