import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { createStaffInvitation, listStaffAndInvitations } from '@/services/staff';

export async function GET() {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.STAFF_MANAGE_FLOOR);
    const data = await listStaffAndInvitations(actor.restaurantId);
    return NextResponse.json(data);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.STAFF_MANAGE_FLOOR);
    const body = await request.json();
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(request.url).origin;
    const result = await createStaffInvitation(actor, body, origin, getClientIp(request));
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
