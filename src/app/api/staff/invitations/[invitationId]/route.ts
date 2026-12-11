import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { revokeInvitation } from '@/services/staff';

export async function DELETE(
  request: Request,
  context: { params: Promise<{ invitationId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.STAFF_MANAGE_FLOOR);
    const { invitationId } = await context.params;
    await revokeInvitation(actor, invitationId, getClientIp(request));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
