import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { confirmSplitParticipantCash } from '@/services/payments';

export async function POST(
  request: Request,
  context: { params: Promise<{ participantId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(
      ['OWNER', 'MANAGER', 'WAITER'],
      PERMISSIONS.PAYMENTS_CONFIRM_CASH
    );
    const { participantId } = await context.params;
    const res = await confirmSplitParticipantCash(actor, participantId, getClientIp(request));
    return NextResponse.json(res);
  } catch (err) {
    return jsonError(err);
  }
}
