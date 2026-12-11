import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { regenerateTableQrToken } from '@/services/tables';

export async function POST(
  request: Request,
  context: { params: Promise<{ tableId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.QR_MANAGE);
    const { tableId } = await context.params;
    const updated = await regenerateTableQrToken(actor, tableId, getClientIp(request));
    return NextResponse.json({ table: updated });
  } catch (err) {
    return jsonError(err);
  }
}
