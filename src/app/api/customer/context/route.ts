import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { listSessionRequests } from '@/services/alerts';
import { getValidatedDiningContext } from '@/services/tables';

export async function GET() {
  try {
    const [user, dining] = await Promise.all([
      getAuthenticatedUser(),
      getValidatedDiningContext().catch(() => null),
    ]);

    const openRequests = dining
      ? await listSessionRequests(dining.restaurant.id, dining.session.id)
      : [];

    return NextResponse.json({
      user: user
        ? {
            id: user.id,
            email: user.email,
            phone: user.phone,
            fullName: user.fullName,
          }
        : null,
      dining,
      openRequests,
    });
  } catch (err) {
    return jsonError(err);
  }
}
