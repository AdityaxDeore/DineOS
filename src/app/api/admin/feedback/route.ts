import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { listAdminFeedback } from '@/services/feedback';

export async function GET(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.FEEDBACK_VIEW);
    const url = new URL(request.url);
    const from = url.searchParams.get('from') || undefined;
    const to = url.searchParams.get('to') || undefined;
    const complaintsOnly = url.searchParams.get('complaintsOnly') === 'true';

    const data = await listAdminFeedback(actor.restaurantId, { from, to, complaintsOnly });
    return NextResponse.json(data);
  } catch (err) {
    return jsonError(err);
  }
}
