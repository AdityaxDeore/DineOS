import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { updateStaffMember } from '@/services/staff';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ memberId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.STAFF_MANAGE_FLOOR);
    const { memberId } = await context.params;
    const body = await request.json();
    const updated = await updateStaffMember(actor, memberId, body, getClientIp(request));
    return NextResponse.json({ member: updated });
  } catch (err) {
    return jsonError(err);
  }
}
