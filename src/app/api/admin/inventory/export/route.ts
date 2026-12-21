import { requireRestaurantAccess } from '@/lib/auth/session';
import { DomainError } from '@/lib/errors';
import { jsonError } from '@/lib/http/responses';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { exportStockMovementsCsv, exportStockOverviewCsv } from '@/services/inventory';

/**
 * GET /api/admin/inventory/export?type=stock
 * GET /api/admin/inventory/export?type=movements[&from=YYYY-MM-DD&to=YYYY-MM-DD]
 *
 * The restaurant always comes from the authenticated actor, never from the
 * request, so an export can't reach another restaurant's data.
 */
export async function GET(request: Request) {
  try {
    const actor = await requireRestaurantAccess(['OWNER', 'MANAGER'], PERMISSIONS.INVENTORY_VIEW);
    const url = new URL(request.url);
    const type = url.searchParams.get('type');

    let result: { csv: string; filename: string };
    if (type === 'stock') {
      result = await exportStockOverviewCsv(actor.restaurantId);
    } else if (type === 'movements') {
      result = await exportStockMovementsCsv(actor.restaurantId, {
        from: url.searchParams.get('from'),
        to: url.searchParams.get('to'),
      });
    } else {
      throw new DomainError('Export type must be "stock" or "movements".', 400);
    }

    return new Response(result.csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${result.filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
