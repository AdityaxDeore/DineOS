import 'server-only';
import { requireSupabaseDb, unwrapList, unwrapMaybe, unwrapVoid } from '@/lib/db';
import type { MemberRole } from '@/lib/permissions/rbac';
import { mapNotification } from '@/lib/supabase/mappers';
import type { DbNotificationRow } from '@/types/database';

export async function notifyRestaurantStaff(params: {
  restaurantId: string;
  roles: MemberRole[];
  type: string;
  title: string;
  body: string;
  link?: string;
}) {
  const db = requireSupabaseDb();
  const recipients = unwrapList(
    await db
      .from('restaurant_members')
      .select('user_id')
      .eq('restaurant_id', params.restaurantId)
      .eq('status', 'ACTIVE')
      .in('role', params.roles)
      .returns<Array<{ user_id: string }>>(),
    'notifyStaffRecipients'
  );

  const uniqueUsers = Array.from(new Set(recipients.map((r) => r.user_id)));
  if (uniqueUsers.length === 0) return [];

  const inserted = unwrapList(
    await db
      .from('notifications')
      .insert(
        uniqueUsers.map((userId) => ({
          restaurant_id: params.restaurantId,
          user_id: userId,
          type: params.type,
          title: params.title,
          body: params.body,
          link: params.link ?? null,
          is_read: false,
        }))
      )
      .select('*')
      .returns<DbNotificationRow[]>(),
    'notifyStaffInsert'
  );

  return inserted.map(mapNotification);
}

export async function listUserNotifications(userId: string) {
  const db = requireSupabaseDb();
  const rows = unwrapList(
    await db
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40)
      .returns<DbNotificationRow[]>(),
    'listUserNotifications'
  );
  return rows.map(mapNotification);
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const db = requireSupabaseDb();
  const updated = unwrapMaybe(
    await db
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle<DbNotificationRow>(),
    'markNotificationRead'
  );
  return updated ? mapNotification(updated) : null;
}

export async function markAllNotificationsRead(userId: string) {
  const db = requireSupabaseDb();
  unwrapVoid(
    await db
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('is_read', false),
    'markAllNotificationsRead'
  );
}
