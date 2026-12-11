import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { createIngredient, listInventoryOverview } from '@/services/inventory';

export async function GET() {
  try {
    const actor = await requireRestaurantAccess(
      ['OWNER', 'MANAGER', 'KITCHEN'],
      PERMISSIONS.INVENTORY_VIEW
    );
    const data = await listInventoryOverview(actor.restaurantId);
    return NextResponse.json(data);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.INVENTORY_MANAGE);
    const body = await request.json();
    const ingredient = await createIngredient(actor, body, getClientIp(request));
    return NextResponse.json({ ingredient }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
