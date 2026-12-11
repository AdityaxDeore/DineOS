import { redirect } from 'next/navigation';
import { getAuthenticatedUser, getUserMemberships } from '@/lib/auth/session';
import { RestaurantSelectorClient } from '@/components/shared/RestaurantSelectorClient';

export default async function SelectRestaurantPage() {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect('/login?next=/select-restaurant');
  }

  const memberships = await getUserMemberships(user.id);
  if (memberships.length === 0) {
    redirect('/customer');
  }

  return (
    <div className="min-h-screen bg-[#f7f4ee] flex items-center justify-center px-4 py-12">
      <RestaurantSelectorClient
        userName={user.fullName || user.email || 'Account'}
        memberships={memberships.map((m) => ({
          restaurantId: m.restaurantId,
          restaurantName: m.restaurantName,
          restaurantSlug: m.restaurantSlug,
          role: m.role,
          department: m.department,
        }))}
      />
    </div>
  );
}
