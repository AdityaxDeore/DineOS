import { NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  getDiningContextCookie,
  resolveActorContext,
} from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { getAuthorizedReceipt } from '@/services/receipts';
import { getValidatedDiningContext } from '@/services/tables';

export async function GET(
  _request: Request,
  context: { params: Promise<{ receiptId: string }> }
) {
  try {
    const { receiptId } = await context.params;
    const [actor, user, dining, rawCookie] = await Promise.all([
      resolveActorContext().catch(() => null),
      getAuthenticatedUser(),
      getValidatedDiningContext().catch(() => null),
      getDiningContextCookie(),
    ]);

    const data = await getAuthorizedReceipt(receiptId, {
      staffRestaurantId: actor?.restaurantId ?? null,
      tableSessionId: dining?.session.id ?? null,
      customerId: user?.id ?? null,
      guestSessionId: dining?.guestSessionId ?? rawCookie?.guestSessionId ?? null,
    });

    return NextResponse.json(data);
  } catch (err) {
    return jsonError(err);
  }
}
