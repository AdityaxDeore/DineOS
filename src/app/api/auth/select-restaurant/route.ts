import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth } from '@/lib/auth/session';
import { jsonError } from '@/lib/http/responses';
import { selectActiveRestaurant } from '@/services/auth';

const schema = z.object({
  restaurantId: z.string().uuid('Valid restaurant ID required'),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
    }
    const result = await selectActiveRestaurant(user.id, parsed.data.restaurantId);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
