import React from 'react';
import { AdminShell } from '@/components/shared/AdminShell';
import { requirePortalPageAccess } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePortalPageAccess(['OWNER', 'MANAGER'], '/admin');

  return (
    <AdminShell
      restaurantName={actor.restaurantName}
      restaurantSlug={actor.restaurantSlug}
      userName={actor.fullName || actor.email || 'Staff'}
      role={actor.role === 'OWNER' ? 'OWNER' : 'MANAGER'}
    >
      {children}
    </AdminShell>
  );
}
