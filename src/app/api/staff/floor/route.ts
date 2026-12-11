import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { getFloorOverview } from '@/services/orders';

export async function GET() {
  try {
    const actor = await requireRestaurantAccess(
      ['OWNER', 'MANAGER', 'WAITER'],
      PERMISSIONS.ORDERS_VIEW
    );
    const overview = await getFloorOverview(actor.restaurantId);
    return NextResponse.json(overview);
  } catch (err) {
    return jsonError(err);
  }
}
