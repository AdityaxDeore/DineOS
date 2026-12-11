import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { listAdminPayments } from '@/services/payments';

export async function GET(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.PAYMENTS_VIEW);
    const url = new URL(request.url);
    const status = url.searchParams.get('status') || undefined;
    const method = url.searchParams.get('method') || undefined;
    const list = await listAdminPayments(actor.restaurantId, { status, method });
    return NextResponse.json({ payments: list });
  } catch (err) {
    return jsonError(err);
  }
}
