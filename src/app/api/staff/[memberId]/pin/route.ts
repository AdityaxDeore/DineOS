import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { setStaffPin } from '@/services/staff';

export async function POST(
  request: Request,
  context: { params: Promise<{ memberId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER', 'WAITER', 'KITCHEN']);
    const { memberId } = await context.params;
    const body = await request.json();
    await setStaffPin(actor, memberId, body, getClientIp(request));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
