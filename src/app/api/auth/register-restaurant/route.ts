import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { createRestaurantWithOwner } from '@/services/auth';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`register-rest:${ip || 'local'}`, {
      limit: 10,
      windowSeconds: 300,
    });
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Too many requests. Please wait.' }, { status: 429 });
    }

    const user = await requireAuth();
    const body = await request.json();
    const result = await createRestaurantWithOwner(user, body, ip);

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
