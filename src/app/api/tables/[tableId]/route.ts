import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { updateTable } from '@/services/tables';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ tableId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.TABLES_MANAGE);
    const { tableId } = await context.params;
    const body = await request.json();
    const updated = await updateTable(actor, tableId, body, getClientIp(request));
    return NextResponse.json({ table: updated });
  } catch (err) {
    return jsonError(err);
  }
}
