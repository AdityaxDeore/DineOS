import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSupabaseDb } from '@/lib/db';
import {
  getEffectivePermissions,
  hasPermission,
  type MemberRole,
  type Permission,
} from '@/lib/permissions/rbac';
import { hashToken, signPayload, verifySignedPayload } from '@/lib/security/crypto';
import { createServerClient } from '@/lib/supabase/server';
import type {
  DbProfileRow,
  DbRestaurantMemberRow,
  DbRestaurantRow,
} from '@/types/database';

export const ACTIVE_RESTAURANT_COOKIE = 'restroos_active_restaurant';
export const PIN_SESSION_COOKIE = 'restroos_pin_session';
export const DINING_CONTEXT_COOKIE = 'restroos_dining_ctx';
export const GUEST_SESSION_COOKIE = 'restroos_guest_id';

export class AuthError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 401) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
  }
}

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  emailConfirmedAt: string | null;
}

export interface ActiveMembershipContext {
  memberId: string;
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  userId: string;
  fullName: string | null;
  email: string | null;
  role: MemberRole;
  status: string;
  permissions: Permission[];
  authMethod: 'SUPABASE' | 'PIN';
}

export interface DiningContext {
  restaurantId: string;
  restaurantSlug: string;
  tableId: string;
  tableNumber: string;
  tableSessionId: string;
  participantId: string;
  guestSessionId: string | null;
  customerId: string | null;
}

const cookieBaseOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const supabase = await createServerClient();
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const user = data.user;
  const db = getSupabaseDb();
  let fullName = (user.user_metadata?.full_name as string | undefined) ?? null;
  let phone = user.phone ?? (user.user_metadata?.phone as string | undefined) ?? null;

  if (db) {
    const { data: existing } = await db
      .from('profiles')
      .select('id, full_name, phone')
      .eq('id', user.id)
      .maybeSingle<Pick<DbProfileRow, 'id' | 'full_name' | 'phone'>>();

    if (!existing) {
      await db.from('profiles').upsert(
        {
          id: user.id,
          email: user.email ?? null,
          phone,
          full_name: fullName,
        },
        { onConflict: 'id', ignoreDuplicates: true }
      );
    } else {
      fullName = existing.full_name ?? fullName;
      phone = existing.phone ?? phone;
    }
  }

  return {
    id: user.id,
    email: user.email ?? null,
    phone,
    fullName,
    emailConfirmedAt: user.email_confirmed_at ?? null,
  };
}

export async function getUserMemberships(userId: string) {
  const db = getSupabaseDb();
  if (!db) return [];

  const { data: members, error } = await db
    .from('restaurant_members')
    .select('id, restaurant_id, role, status, permissions, department, assigned_section, user_id')
    .eq('user_id', userId)
    .eq('status', 'ACTIVE');

  if (error || !members || members.length === 0) return [];

  const restaurantIds = Array.from(new Set(members.map((m) => m.restaurant_id)));

  const [{ data: restRows }, { data: profileRow }] = await Promise.all([
    db
      .from('restaurants')
      .select('id, slug, name, is_active')
      .in('id', restaurantIds)
      .eq('is_active', true),
    db
      .from('profiles')
      .select('id, full_name, email')
      .eq('id', userId)
      .maybeSingle<Pick<DbProfileRow, 'id' | 'full_name' | 'email'>>(),
  ]);

  const restMap = new Map(
    (restRows ?? ([] as Array<Pick<DbRestaurantRow, 'id' | 'slug' | 'name' | 'is_active'>>)).map(
      (r) => [r.id, r]
    )
  );

  return members
    .filter((m) => restMap.has(m.restaurant_id))
    .map((m) => {
      const rest = restMap.get(m.restaurant_id)!;
      return {
        memberId: m.id as string,
        restaurantId: m.restaurant_id as string,
        restaurantSlug: rest.slug,
        restaurantName: rest.name,
        role: m.role as MemberRole,
        status: m.status as string,
        permissions: (Array.isArray(m.permissions) ? m.permissions : []) as string[],
        department: (m.department as string | null) ?? null,
        assignedSection: (m.assigned_section as string | null) ?? null,
        userId: m.user_id as string,
        fullName: profileRow?.full_name ?? null,
        email: profileRow?.email ?? null,
      };
    });
}

export async function setActiveRestaurantCookie(restaurantId: string): Promise<void> {
  const cookieStore = await cookies();
  const signed = signPayload({ restaurantId }, 60 * 60 * 24 * 30);
  cookieStore.set(ACTIVE_RESTAURANT_COOKIE, signed, {
    ...cookieBaseOptions,
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearActiveRestaurantCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ACTIVE_RESTAURANT_COOKIE);
}

export async function setPinSessionCookie(rawToken: string, ttlSeconds = 60 * 60 * 8): Promise<void> {
  const cookieStore = await cookies();
  const signed = signPayload({ rawToken }, ttlSeconds);
  cookieStore.set(PIN_SESSION_COOKIE, signed, {
    ...cookieBaseOptions,
    maxAge: ttlSeconds,
  });
}

export async function clearPinSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(PIN_SESSION_COOKIE);
}

export async function getActivePinSession(): Promise<ActiveMembershipContext | null> {
  const db = getSupabaseDb();
  if (!db) return null;

  const cookieStore = await cookies();
  const raw = cookieStore.get(PIN_SESSION_COOKIE)?.value;
  if (!raw) return null;

  const parsed = verifySignedPayload<{ rawToken: string }>(raw);
  if (!parsed?.rawToken) return null;

  const tokenHash = hashToken(parsed.rawToken);
  const { data: pinSess } = await db
    .from('staff_pin_sessions')
    .select('id, member_id, restaurant_id')
    .eq('token_hash', tokenHash)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle<{ id: string; member_id: string; restaurant_id: string }>();

  if (!pinSess) return null;

  const [{ data: member }, { data: restaurant }] = await Promise.all([
    db
      .from('restaurant_members')
      .select('id, restaurant_id, user_id, role, status, permissions')
      .eq('id', pinSess.member_id)
      .eq('status', 'ACTIVE')
      .maybeSingle<
        Pick<DbRestaurantMemberRow, 'id' | 'restaurant_id' | 'user_id' | 'role' | 'status' | 'permissions'>
      >(),
    db
      .from('restaurants')
      .select('id, slug, name, is_active')
      .eq('id', pinSess.restaurant_id)
      .eq('is_active', true)
      .maybeSingle<Pick<DbRestaurantRow, 'id' | 'slug' | 'name' | 'is_active'>>(),
  ]);

  if (!member || !restaurant) return null;

  const { data: profile } = await db
    .from('profiles')
    .select('full_name, email')
    .eq('id', member.user_id)
    .maybeSingle<Pick<DbProfileRow, 'full_name' | 'email'>>();

  return {
    memberId: member.id,
    restaurantId: member.restaurant_id,
    restaurantSlug: restaurant.slug,
    restaurantName: restaurant.name,
    userId: member.user_id,
    fullName: profile?.full_name ?? null,
    email: profile?.email ?? null,
    role: member.role as MemberRole,
    status: member.status,
    permissions: getEffectivePermissions(member.role as MemberRole, member.permissions ?? []),
    authMethod: 'PIN',
  };
}

function selectActiveMembership(
  memberships: Awaited<ReturnType<typeof getUserMemberships>>,
  rawCookie?: string
): ActiveMembershipContext | null {
  if (memberships.length === 0) return null;

  let chosen = memberships[0];
  if (rawCookie) {
    const parsed = verifySignedPayload<{ restaurantId: string }>(rawCookie);
    if (parsed?.restaurantId) {
      const matched = memberships.find((membership) => membership.restaurantId === parsed.restaurantId);
      if (matched) chosen = matched;
      else if (memberships.length > 1) return null;
    } else if (memberships.length > 1) {
      return null;
    }
  } else if (memberships.length > 1) {
    return null;
  }

  return {
    memberId: chosen.memberId,
    restaurantId: chosen.restaurantId,
    restaurantSlug: chosen.restaurantSlug,
    restaurantName: chosen.restaurantName,
    userId: chosen.userId,
    fullName: chosen.fullName,
    email: chosen.email,
    role: chosen.role as MemberRole,
    status: chosen.status,
    permissions: getEffectivePermissions(chosen.role as MemberRole, chosen.permissions ?? []),
    authMethod: 'SUPABASE',
  };
}

export async function getActiveMembership(userId: string): Promise<ActiveMembershipContext | null> {
  const memberships = await getUserMemberships(userId);
  const cookieStore = await cookies();
  return selectActiveMembership(memberships, cookieStore.get(ACTIVE_RESTAURANT_COOKIE)?.value);
}

export async function resolveActorContext(): Promise<ActiveMembershipContext | null> {
  const user = await getAuthenticatedUser();
  if (user) {
    const membership = await getActiveMembership(user.id);
    if (membership) return membership;
  }
  return getActivePinSession();
}

export async function requireAuth(): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw new AuthError('Authentication required', 401);
  }
  return user;
}

export async function requireRestaurantAccess(
  allowedRoles: MemberRole[],
  requiredPermission?: Permission
): Promise<ActiveMembershipContext> {
  const ctx = await resolveActorContext();
  if (!ctx) {
    throw new AuthError('Active restaurant membership required', 401);
  }
  if (!allowedRoles.includes(ctx.role)) {
    throw new AuthError(`Role ${ctx.role} is not authorized for this action`, 403);
  }
  if (requiredPermission && !hasPermission(ctx.role, ctx.permissions, requiredPermission)) {
    throw new AuthError(`Missing required permission: ${requiredPermission}`, 403);
  }
  return ctx;
}

export async function requirePortalPageAccess(
  allowedRoles: MemberRole[],
  currentPath: string
): Promise<ActiveMembershipContext> {
  const user = await getAuthenticatedUser();
  const pinCtx = user ? null : await getActivePinSession();

  if (!user && !pinCtx) {
    redirect(`/login?next=${encodeURIComponent(currentPath)}`);
  }

  if (user) {
    // Resolve the active workspace from the membership query already loaded here.
    // Calling getActiveMembership() would fetch memberships, restaurants and profile a second time.
    const memberships = await getUserMemberships(user.id);
    if (memberships.length === 0) {
      redirect('/customer');
    }
    const cookieStore = await cookies();
    const active = selectActiveMembership(
      memberships,
      cookieStore.get(ACTIVE_RESTAURANT_COOKIE)?.value
    );
    if (!active) {
      redirect('/select-restaurant');
    }
    if (!allowedRoles.includes(active.role)) {
      redirect('/login?error=forbidden');
    }
    return active;
  }

  if (pinCtx) {
    if (!allowedRoles.includes(pinCtx.role)) {
      redirect('/login?error=forbidden');
    }
    return pinCtx;
  }

  redirect('/login');
}

export async function recordAuditLog(params: {
  restaurantId?: string | null;
  actorUserId?: string | null;
  actorMemberId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  const db = getSupabaseDb();
  if (!db) return;

  await db.from('staff_audit_logs').insert({
    restaurant_id: params.restaurantId ?? null,
    actor_user_id: params.actorUserId ?? null,
    actor_member_id: params.actorMemberId ?? null,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    metadata: params.metadata ?? null,
    ip_address: params.ipAddress ?? null,
  });
}

export async function setDiningContextCookie(ctx: DiningContext): Promise<void> {
  const cookieStore = await cookies();
  const signed = signPayload(ctx, 60 * 60 * 12);
  cookieStore.set(DINING_CONTEXT_COOKIE, signed, {
    ...cookieBaseOptions,
    maxAge: 60 * 60 * 12,
  });
}

export async function getDiningContextCookie(): Promise<DiningContext | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(DINING_CONTEXT_COOKIE)?.value;
  if (!raw) return null;
  return verifySignedPayload<DiningContext>(raw);
}

export async function clearDiningContextCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(DINING_CONTEXT_COOKIE);
}

export async function getOrCreateGuestSessionId(): Promise<string> {
  const cookieStore = await cookies();
  const existing = cookieStore.get(GUEST_SESSION_COOKIE)?.value;
  if (existing) {
    const parsed = verifySignedPayload<{ guestId: string }>(existing);
    if (parsed?.guestId) return parsed.guestId;
  }
  const guestId = crypto.randomUUID();
  const signed = signPayload({ guestId }, 60 * 60 * 24 * 30);
  cookieStore.set(GUEST_SESSION_COOKIE, signed, {
    ...cookieBaseOptions,
    maxAge: 60 * 60 * 24 * 30,
  });
  return guestId;
}
