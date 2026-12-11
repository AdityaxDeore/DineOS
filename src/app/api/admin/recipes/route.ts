import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { upsertRecipe } from '@/services/inventory';

export async function POST(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.INVENTORY_MANAGE);
    const body = await request.json();
    const recipe = await upsertRecipe(actor, body, getClientIp(request));
    return NextResponse.json({ recipe });
  } catch (err) {
    return jsonError(err);
  }
}
