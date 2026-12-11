import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { TableQrEntryClient } from '@/components/customer/TableQrEntryClient';
import { getAuthenticatedUser } from '@/lib/auth/session';
import { getSupabaseDb, unwrapMaybe } from '@/lib/db';
import { mapRestaurant, mapTable } from '@/lib/supabase/mappers';
import type { DbRestaurantRow, DbRestaurantTableRow } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function RestaurantTableQrPage({
  params,
}: {
  params: Promise<{ restaurantSlug: string; qrToken: string }>;
}) {
  const { restaurantSlug, qrToken } = await params;
  const db = getSupabaseDb();

  if (!db) {
    return (
      <div className="min-h-screen bg-[#f7f4ee] flex items-center justify-center px-4">
        <div className="max-w-md rounded-xl border border-[#171717]/10 bg-white p-6 text-center space-y-2">
          <AlertCircle className="mx-auto h-8 w-8 text-[#c2410c]" strokeWidth={1.75} />
          <h1 className="text-base font-medium text-[#171717]">Database not configured</h1>
          <p className="text-xs text-[#525252]">
            Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local to validate table QR codes.
          </p>
        </div>
      </div>
    );
  }

  const restaurantRow = unwrapMaybe(
    await db
      .from('restaurants')
      .select('*')
      .eq('slug', restaurantSlug)
      .maybeSingle<DbRestaurantRow>(),
    'qrPageRestaurant'
  );

  const tableRow = restaurantRow
    ? unwrapMaybe(
        await db
          .from('restaurant_tables')
          .select('*')
          .eq('restaurant_id', restaurantRow.id)
          .eq('qr_token', qrToken)
          .maybeSingle<DbRestaurantTableRow>(),
        'qrPageTable'
      )
    : null;

  if (!restaurantRow || !restaurantRow.is_active || !tableRow || !tableRow.is_active) {
    return (
      <div className="min-h-screen bg-[#f7f4ee] flex items-center justify-center px-4">
        <div className="max-w-md rounded-xl border border-[#171717]/10 bg-white p-6 text-center space-y-3">
          <AlertCircle className="mx-auto h-8 w-8 text-[#dc2626]" strokeWidth={1.75} />
          <h1 className="text-base font-medium text-[#171717]">
            {!restaurantRow || !restaurantRow.is_active || !tableRow
              ? 'QR code is invalid or expired'
              : 'This table is currently unavailable'}
          </h1>
          <p className="text-xs text-[#525252]">
            Please ask a staff member for an updated table QR code.
          </p>
          <Link
            href="/"
            className="inline-block text-xs font-medium text-[#c2410c] hover:underline"
          >
            Go to RestroOS home
          </Link>
        </div>
      </div>
    );
  }

  const restaurant = mapRestaurant(restaurantRow);
  const table = mapTable(tableRow);

  const activeSession = unwrapMaybe(
    await db
      .from('table_sessions')
      .select('id')
      .eq('table_id', table.id)
      .eq('status', 'ACTIVE')
      .maybeSingle<{ id: string }>(),
    'qrPageActiveSession'
  );

  const user = await getAuthenticatedUser();

  return (
    <TableQrEntryClient
      restaurant={{
        name: restaurant.name,
        slug: restaurant.slug,
        address: restaurant.address,
        phone: restaurant.phone,
      }}
      table={{
        tableNumber: table.tableNumber,
        section: table.section,
        capacity: table.capacity,
      }}
      qrToken={qrToken}
      activeSessionExists={Boolean(activeSession)}
      allowGuestOrders={restaurant.orderingPreferences.allowGuestOrders}
      isSignedInUser={Boolean(user)}
      signedInName={user?.fullName ?? null}
    />
  );
}
