import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { transferTableSession } from '@/services/tables';

const schema = z.object({
  toTableId: z.string().uuid('Valid target table ID required'),
});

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
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid transfer target' },
        { status: 400 }
      );
    }

    const updated = await transferTableSession(
      actor,
      sessionId,
      parsed.data.toTableId,
      getClientIp(request)
    );
    return NextResponse.json({ session: updated });
  } catch (err) {
    return jsonError(err);
  }
}
