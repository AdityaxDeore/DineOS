import { KitchenBoardClient } from '@/components/kitchen/KitchenBoardClient';
import { requirePortalPageAccess } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function KitchenOrdersPage() {
  const actor = await requirePortalPageAccess(['KITCHEN', 'MANAGER', 'OWNER'], '/kitchen/orders');
  return (
    <KitchenBoardClient
      restaurantId={actor.restaurantId}
      authMethod={actor.authMethod}
      view="active"
    />
  );
}
