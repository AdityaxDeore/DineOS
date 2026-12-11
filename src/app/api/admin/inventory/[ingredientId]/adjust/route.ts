import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { getClientIp, jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { adjustIngredientStock } from '@/services/inventory';

export async function POST(
  request: Request,
  context: { params: Promise<{ ingredientId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.INVENTORY_MANAGE);
    const { ingredientId } = await context.params;
    const body = await request.json();
    const result = await adjustIngredientStock(actor, ingredientId, body, getClientIp(request));
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
