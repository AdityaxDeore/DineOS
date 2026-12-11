import { NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  getDiningContextCookie,
  resolveActorContext,
} from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS, hasPermission } from '@/lib/permissions/rbac';
import { listReceiptsForAdmin, listReceiptsForCustomer } from '@/services/receipts';
import { getValidatedDiningContext } from '@/services/tables';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const scope = url.searchParams.get('scope');
    const search = url.searchParams.get('search') || undefined;
    const from = url.searchParams.get('from') || undefined;
    const to = url.searchParams.get('to') || undefined;

    if (scope === 'admin') {
      const actor = await resolveActorContext();
      if (!actor || !hasPermission(actor.role, actor.permissions, PERMISSIONS.RECEIPTS_VIEW)) {
        return NextResponse.json({ error: 'Not authorized to view restaurant receipts.' }, { status: 403 });
      }
      const list = await listReceiptsForAdmin(actor.restaurantId, { search, from, to });
      return NextResponse.json({ receipts: list });
    }

    const [user, dining, rawCookie] = await Promise.all([
      getAuthenticatedUser(),
      getValidatedDiningContext().catch(() => null),
      getDiningContextCookie(),
    ]);

    const list = await listReceiptsForCustomer(
      {
        tableSessionId: dining?.session.id ?? null,
        customerId: user?.id ?? null,
        guestSessionId: dining?.guestSessionId ?? rawCookie?.guestSessionId ?? null,
      },
      { search, from, to }
    );
    return NextResponse.json({ receipts: list });
  } catch (err) {
    return jsonError(err);
  }
}
