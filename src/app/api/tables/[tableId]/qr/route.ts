import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { requireSupabaseDb, unwrapMaybe } from '@/lib/db';
import { getAppOrigin } from '@/lib/http/origin';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { generateTableQrPngBuffer, generateTableQrSvg } from '@/lib/qr';
import { mapTable } from '@/lib/supabase/mappers';
import { buildTableQrUrl } from '@/services/tables';
import type { DbRestaurantTableRow } from '@/types/database';

export async function GET(
  request: Request,
  context: { params: Promise<{ tableId: string }> }
) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.QR_MANAGE);
    const { tableId } = await context.params;
    const urlObj = new URL(request.url);
    const format = urlObj.searchParams.get('format') === 'svg' ? 'svg' : 'png';

    const db = requireSupabaseDb();
    const tableRow = unwrapMaybe(
      await db
        .from('restaurant_tables')
        .select('*')
        .eq('id', tableId)
        .eq('restaurant_id', actor.restaurantId)
        .maybeSingle<DbRestaurantTableRow>(),
      'downloadTableQr'
    );

    if (!tableRow) {
      return NextResponse.json({ error: 'Table not found.' }, { status: 404 });
    }

    const table = mapTable(tableRow);
    const origin = getAppOrigin(request);
    const targetUrl = buildTableQrUrl(origin, actor.restaurantSlug, table.qrToken);
    const safeName = table.tableNumber.replace(/[^a-zA-Z0-9_-]/g, '_');

    if (format === 'svg') {
      const svg = await generateTableQrSvg(targetUrl);
      return new NextResponse(svg, {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Content-Disposition': `attachment; filename="table-${safeName}-qr.svg"`,
        },
      });
    }

    const png = await generateTableQrPngBuffer(targetUrl);
    return new NextResponse(new Uint8Array(png), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Content-Disposition': `attachment; filename="table-${safeName}-qr.png"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
