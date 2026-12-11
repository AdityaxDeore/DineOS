import { NextResponse } from 'next/server';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { createGame, listGamesWorkspace } from '@/services/games';
import { getValidatedDiningContext } from '@/services/tables';

export async function GET() {
  try {
    const [user, dining] = await Promise.all([
      getAuthenticatedUser(),
      getValidatedDiningContext(),
    ]);
    if (!dining) {
      return NextResponse.json(
        { error: 'Join a table QR session to play table mini-games.' },
        { status: 401 }
      );
    }

    const data = await listGamesWorkspace({
      restaurantId: dining.restaurant.id,
      tableId: dining.table.id,
      tableNumber: dining.table.tableNumber,
      tableSessionId: dining.session.id,
      customerId: user?.id ?? dining.customerId ?? null,
      guestSessionId: user ? null : dining.guestSessionId,
      displayName: user?.fullName || `Table ${dining.table.tableNumber}`,
    });

    return NextResponse.json(data);
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(request: Request) {
  try {
    const [user, dining] = await Promise.all([
      getAuthenticatedUser(),
      getValidatedDiningContext(),
    ]);
    if (!dining) {
      return NextResponse.json(
        { error: 'Join a table QR session to start a game.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const game = await createGame(
      {
        restaurantId: dining.restaurant.id,
        tableId: dining.table.id,
        tableNumber: dining.table.tableNumber,
        tableSessionId: dining.session.id,
        customerId: user?.id ?? dining.customerId ?? null,
        guestSessionId: user ? null : dining.guestSessionId,
        displayName: user?.fullName || `Table ${dining.table.tableNumber}`,
      },
      body
    );

    return NextResponse.json({ game }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
