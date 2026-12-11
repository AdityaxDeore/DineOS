import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { closeTableSession } from '@/services/tables';

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(
      ['OWNER', 'MANAGER', 'WAITER'],
      PERMISSIONS.ORDERS_WAITER_UPDATE
    );
    const { sessionId } = await context.params;
    const closed = await closeTableSession(actor, sessionId, getClientIp(request));
    return NextResponse.json({ session: closed });
  } catch (err) {
    return jsonError(err);
  }
}
