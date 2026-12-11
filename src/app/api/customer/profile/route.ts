import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/session';
import { requireSupabaseDb, unwrapMaybe } from '@/lib/db';
import { jsonError } from '@/lib/http/responses';
import { customerProfileUpdateSchema } from '@/lib/validations/schemas';
import type { DbProfileRow } from '@/types/database';

export async function GET() {
  try {
    const user = await requireAuth();
    return NextResponse.json({
      profile: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    const body = await request.json();
    const parsed = customerProfileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid profile input' },
        { status: 400 }
      );
    }

    const db = requireSupabaseDb();
    const updated = unwrapMaybe(
      await db
        .from('profiles')
        .update({
          full_name: parsed.data.fullName,
          phone: parsed.data.phone || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)
        .select('*')
        .maybeSingle<DbProfileRow>(),
      'updateCustomerProfile'
    );

    return NextResponse.json({
      profile: {
        id: user.id,
        email: user.email,
        fullName: updated?.full_name ?? parsed.data.fullName,
        phone: updated?.phone ?? (parsed.data.phone || null),
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
