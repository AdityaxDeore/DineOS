import { NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  getDiningContextCookie,
} from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { getCustomerOrderDetail } from '@/services/orders';
import { getValidatedDiningContext } from '@/services/tables';

export async function GET(
  _request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const [user, dining, rawCookie] = await Promise.all([
      getAuthenticatedUser(),
      getValidatedDiningContext().catch(() => null),
      getDiningContextCookie(),
    ]);

    const order = await getCustomerOrderDetail(orderId, {
      tableSessionId: dining?.session.id ?? null,
      customerId: user?.id ?? null,
      guestSessionId: dining?.guestSessionId ?? rawCookie?.guestSessionId ?? null,
    });

    return NextResponse.json({ order });
  } catch (err) {
    return jsonError(err);
  }
}
