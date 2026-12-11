import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { confirmCashPayment } from '@/services/orders';

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(
      ['OWNER', 'MANAGER', 'WAITER'],
      PERMISSIONS.PAYMENTS_CONFIRM_CASH
    );
    const { orderId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const result = await confirmCashPayment(actor, orderId, body, getClientIp(request));
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
