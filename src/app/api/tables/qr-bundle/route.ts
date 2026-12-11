import { NextResponse } from 'next/server';
import { requireRestaurantAccess } from '@/lib/auth/session';
import { requireSupabaseDb, unwrapList } from '@/lib/db';
import { getAppOrigin } from '@/lib/http/origin';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import {
  generateAllTablesQrZipBuffer,
  generatePrintableQrStickerSheetPdf,
} from '@/lib/qr';
import { mapTable } from '@/lib/supabase/mappers';
import type { DbRestaurantTableRow } from '@/types/database';

export async function GET(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.QR_MANAGE);
    const urlObj = new URL(request.url);
    const format = urlObj.searchParams.get('format') === 'pdf' ? 'pdf' : 'zip';

    const db = requireSupabaseDb();
    const tableRows = unwrapList(
      await db
        .from('restaurant_tables')
        .select('*')
        .eq('restaurant_id', actor.restaurantId)
        .eq('is_active', true)
        .order('table_number', { ascending: true })
        .returns<DbRestaurantTableRow[]>(),
      'downloadQrBundle'
    );
    const tables = tableRows.map(mapTable);

    const origin = getAppOrigin(request);

    if (format === 'pdf') {
      const pdf = await generatePrintableQrStickerSheetPdf({
        restaurantName: actor.restaurantName,
        restaurantSlug: actor.restaurantSlug,
        appOrigin: origin,
        tables,
      });
      return new NextResponse(new Uint8Array(pdf), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${actor.restaurantSlug}-table-stickers.pdf"`,
        },
      });
    }

    const zip = await generateAllTablesQrZipBuffer({
      restaurantName: actor.restaurantName,
      restaurantSlug: actor.restaurantSlug,
      appOrigin: origin,
      tables,
    });
    return new NextResponse(new Uint8Array(zip), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${actor.restaurantSlug}-qr-pack.zip"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
