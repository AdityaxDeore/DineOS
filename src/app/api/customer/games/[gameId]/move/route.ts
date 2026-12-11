import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { makeGameMove } from '@/services/games';
import { getValidatedDiningContext } from '@/services/tables';

export async function POST(
  request: Request,
  context: { params: Promise<{ gameId: string }> }
) {
  try {
    const { gameId } = await context.params;
    const [user, dining] = await Promise.all([
      getAuthenticatedUser(),
      getValidatedDiningContext(),
    ]);
    if (!dining) {
      return NextResponse.json({ error: 'Active table session required.' }, { status: 401 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const game = await makeGameMove(
      {
        restaurantId: dining.restaurant.id,
        tableId: dining.table.id,
        tableNumber: dining.table.tableNumber,
        tableSessionId: dining.session.id,
        customerId: user?.id ?? dining.customerId ?? null,
        guestSessionId: user ? null : dining.guestSessionId,
        displayName: user?.fullName || `Table ${dining.table.tableNumber}`,
      },
      gameId,
      body
    );

    return NextResponse.json({ game });
  } catch (err) {
    return jsonError(err);
  }
}
