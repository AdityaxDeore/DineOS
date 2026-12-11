import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { archiveMenuCategory, updateMenuCategory } from '@/services/menu';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ categoryId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.MENU_MANAGE);
    const { categoryId } = await context.params;
    const body = await request.json();
    const category = await updateMenuCategory(actor, categoryId, body, getClientIp(request));
    return NextResponse.json({ category });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ categoryId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.MENU_MANAGE);
    const { categoryId } = await context.params;
    const category = await archiveMenuCategory(actor, categoryId, getClientIp(request));
    return NextResponse.json({ category });
  } catch (err) {
    return jsonError(err);
  }
}
