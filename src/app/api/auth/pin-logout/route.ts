import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { PIN_SESSION_COOKIE } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { revokePinSessionByCookie } from '@/services/auth';

export async function POST() {
  try {
    const cookieStore = await cookies();
    const rawCookie = cookieStore.get(PIN_SESSION_COOKIE)?.value;
    await revokePinSessionByCookie(rawCookie);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
