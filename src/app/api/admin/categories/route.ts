import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { createMenuCategory, listAdminMenuAndCategories } from '@/services/menu';

export async function GET() {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.MENU_MANAGE);
    const data = await listAdminMenuAndCategories(actor.restaurantId);
    return NextResponse.json({ categories: data.categories });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.MENU_MANAGE);
    const body = await request.json();
    const category = await createMenuCategory(actor, body, getClientIp(request));
    return NextResponse.json({ category }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
