import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { getRestaurantAnalytics } from '@/services/analytics';

export async function GET(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.ANALYTICS_VIEW);
    const url = new URL(request.url);
    const preset = url.searchParams.get('range') || '7d';
    const fromParam = url.searchParams.get('from');
    const toParam = url.searchParams.get('to');

    const to = toParam ? new Date(toParam) : new Date();
    if (toParam && !Number.isNaN(to.getTime())) {
      to.setHours(23, 59, 59, 999);
    }

    let from: Date;
    if (fromParam && !Number.isNaN(new Date(fromParam).getTime())) {
      from = new Date(fromParam);
      from.setHours(0, 0, 0, 0);
    } else if (preset === 'today') {
      from = new Date();
      from.setHours(0, 0, 0, 0);
    } else if (preset === '30d') {
      from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    } else if (preset === '90d') {
      from = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    } else {
      from = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    }

    const analytics = await getRestaurantAnalytics(actor.restaurantId, { from, to });
    return NextResponse.json({
      range: { from: from.toISOString(), to: to.toISOString(), preset },
      analytics,
    });
  } catch (err) {
    return jsonError(err);
  }
}
