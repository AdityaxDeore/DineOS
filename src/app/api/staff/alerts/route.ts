import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { listFloorAlerts } from '@/services/alerts';

export async function GET(request: Request) {
  try {
    const actor = await requireRestaurantAccess(
      ['OWNER', 'MANAGER', 'WAITER'],
      PERMISSIONS.ALERTS_MANAGE
    );
    const url = new URL(request.url);
    const includeResolved = url.searchParams.get('includeResolved') === 'true';
    const alerts = await listFloorAlerts(actor.restaurantId, includeResolved);
    return NextResponse.json({ alerts });
  } catch (err) {
    return jsonError(err);
  }
}
