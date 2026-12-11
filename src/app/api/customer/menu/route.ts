import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/http/responses';
import { getCustomerMenuCatalog } from '@/services/menu';
import { getPublicRestaurantBySlug } from '@/services/restaurants';
import { getValidatedDiningContext } from '@/services/tables';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const slug = url.searchParams.get('slug')?.trim().toLowerCase();

    const dining = await getValidatedDiningContext().catch(() => null);
    if (dining) {
      const catalog = await getCustomerMenuCatalog(dining.restaurant.id);
      return NextResponse.json({
        restaurant: dining.restaurant,
        table: dining.table,
        session: dining.session,
        canOrder: true,
        ...catalog,
      });
    }

    if (slug) {
      const restaurant = await getPublicRestaurantBySlug(slug);
      if (!restaurant) {
        return NextResponse.json({ error: 'Restaurant not found.' }, { status: 404 });
      }
      const catalog = await getCustomerMenuCatalog(restaurant.id);
      return NextResponse.json({
        restaurant,
        table: null,
        session: null,
        canOrder: false,
        ...catalog,
      });
    }

    return NextResponse.json(
      { error: 'No active table dining session found. Scan a table QR code first.' },
      { status: 404 }
    );
  } catch (err) {
    return jsonError(err);
  }
}
