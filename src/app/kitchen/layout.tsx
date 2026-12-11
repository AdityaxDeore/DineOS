import React from 'react';
import { KitchenShell } from '@/components/kitchen/KitchenShell';
import { requirePortalPageAccess } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function KitchenLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePortalPageAccess(['KITCHEN', 'MANAGER', 'OWNER'], '/kitchen');

  return (
    <KitchenShell
      restaurantName={actor.restaurantName}
      userName={actor.fullName || actor.email || 'Kitchen Staff'}
      role={actor.role}
      authMethod={actor.authMethod}
    >
      {children}
    </KitchenShell>
  );
}
