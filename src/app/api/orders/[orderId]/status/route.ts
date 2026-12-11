import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { transitionOrderStatus } from '@/services/orders';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER', 'KITCHEN', 'WAITER']);
    const { orderId } = await context.params;
    const body = await request.json();
    const order = await transitionOrderStatus(actor, orderId, body, getClientIp(request));
    return NextResponse.json({ order });
  } catch (err) {
    return jsonError(err);
  }
}
