import { NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  getDiningContextCookie,
  resolveActorContext,
} from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { createOrderBillSplit, getOrderBillSplit } from '@/services/payments';
import { getValidatedDiningContext } from '@/services/tables';

async function resolveRequester() {
  const [actor, user, dining, rawCookie] = await Promise.all([
    resolveActorContext().catch(() => null),
    getAuthenticatedUser(),
    getValidatedDiningContext().catch(() => null),
    getDiningContextCookie(),
  ]);

  return {
    staffRestaurantId: actor?.restaurantId ?? null,
    tableSessionId: dining?.session.id ?? null,
    customerId: user?.id ?? null,
    guestSessionId: dining?.guestSessionId ?? rawCookie?.guestSessionId ?? null,
    createdByUserId: user?.id ?? actor?.userId ?? null,
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const requester = await resolveRequester();
    const data = await getOrderBillSplit(orderId, requester);
    return NextResponse.json(data);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const requester = await resolveRequester();
    const body = await request.json();
    const data = await createOrderBillSplit(orderId, body, requester);
    return NextResponse.json(data, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
