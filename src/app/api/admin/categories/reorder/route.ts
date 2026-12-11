import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { reorderMenuCategories } from '@/services/menu';

export async function POST(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.MENU_MANAGE);
    const body = await request.json();
    await reorderMenuCategories(actor, body);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
