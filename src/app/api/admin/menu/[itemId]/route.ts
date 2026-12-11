import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { archiveMenuItem, updateMenuItem } from '@/services/menu';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ itemId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.MENU_MANAGE);
    const { itemId } = await context.params;
    const body = await request.json();
    const item = await updateMenuItem(actor, itemId, body, getClientIp(request));
    return NextResponse.json({ item });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ itemId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.MENU_MANAGE);
    const { itemId } = await context.params;
    const item = await archiveMenuItem(actor, itemId, getClientIp(request));
    return NextResponse.json({ item });
  } catch (err) {
    return jsonError(err);
  }
}
