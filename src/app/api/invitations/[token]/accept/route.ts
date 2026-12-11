import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { acceptStaffInvitation } from '@/services/staff';

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const user = await requireAuth();
    const ip = getClientIp(request);
    const result = await acceptStaffInvitation(token, user, ip);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
