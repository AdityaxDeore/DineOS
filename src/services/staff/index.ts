import 'server-only';
import { setActiveRestaurantCookie, type ActiveMembershipContext, type AuthenticatedUser } from '@/lib/auth/session';
import { requireSupabaseDb, unwrapData, unwrapList, unwrapMaybe, unwrapVoid } from '@/lib/db';
import { sendStaffInvitationEmail } from '@/lib/email/smtp';
import { DomainError } from '@/lib/errors';
import {
  canAssignPermissions,
  canInviteRole,
  canManageMember,
  getPortalRouteForRole,
  type MemberRole,
} from '@/lib/permissions/rbac';
import { generateSecureToken, hashPin, hashToken } from '@/lib/security/crypto';
import { mapInvitation, mapMember } from '@/lib/supabase/mappers';
import {
  setStaffPinSchema,
  staffInviteSchema,
  staffUpdateSchema,
} from '@/lib/validations/schemas';
import type {
  DbProfileRow,
  DbRestaurantMemberRow,
  DbRestaurantRow,
  DbStaffInvitationRow,
} from '@/types/database';

export async function listStaffAndInvitations(restaurantId: string) {
  const db = requireSupabaseDb();

  const [memberRows, invitationRows] = await Promise.all([
    unwrapList(
      await db
        .from('restaurant_members')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false })
        .returns<DbRestaurantMemberRow[]>(),
      'listStaffMembers'
    ),
    unwrapList(
      await db
        .from('staff_invitations')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: false })
        .returns<DbStaffInvitationRow[]>(),
      'listStaffInvitations'
    ),
  ]);

  const userIds = Array.from(new Set(memberRows.map((m) => m.user_id)));
  const profileRows =
    userIds.length > 0
      ? unwrapList(
          await db
            .from('profiles')
            .select('id, full_name, email, phone')
            .in('id', userIds)
            .returns<Array<Pick<DbProfileRow, 'id' | 'full_name' | 'email' | 'phone'>>>(),
          'listStaffProfiles'
        )
      : [];

  const profileMap = new Map(profileRows.map((p) => [p.id, p]));

  return {
    members: memberRows.map((row) => {
      const m = mapMember(row);
      const prof = profileMap.get(m.userId);
      return {
        id: m.id,
        userId: m.userId,
        role: m.role,
        status: m.status,
        permissions: m.permissions,
        department: m.department,
        assignedSection: m.assignedSection,
        hasPin: Boolean(m.pinHash),
        joinedAt: m.joinedAt,
        lastActiveAt: m.lastActiveAt,
        fullName: prof?.full_name ?? null,
        email: prof?.email ?? null,
        phone: prof?.phone ?? null,
      };
    }),
    invitations: invitationRows.map((row) => {
      const inv = mapInvitation(row);
      return {
        id: inv.id,
        fullName: inv.fullName,
        email: inv.email,
        phone: inv.phone,
        role: inv.role,
        department: inv.department,
        assignedSection: inv.assignedSection,
        status: inv.status,
        expiresAt: inv.expiresAt,
        acceptedAt: inv.acceptedAt,
        createdAt: inv.createdAt,
      };
    }),
  };
}

export async function createStaffInvitation(
  actor: ActiveMembershipContext,
  rawInput: unknown,
  appOrigin: string,
  ipAddress?: string | null
) {
  const parsed = staffInviteSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid invitation input', 400);
  }
  const input = parsed.data;

  if (!canInviteRole(actor.role, input.role)) {
    throw new DomainError(`Your role (${actor.role}) cannot invite ${input.role} members.`, 403);
  }

  if (!canAssignPermissions(actor.role, actor.permissions, input.permissions)) {
    throw new DomainError('Cannot grant permissions beyond your own authority.', 403);
  }

  const db = requireSupabaseDb();

  const restaurant = unwrapMaybe(
    await db
      .from('restaurants')
      .select('id, name')
      .eq('id', actor.restaurantId)
      .maybeSingle<Pick<DbRestaurantRow, 'id' | 'name'>>(),
    'inviteRestaurant'
  );

  if (!restaurant) {
    throw new DomainError('Restaurant not found', 404);
  }

  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

  const createdRow = unwrapData<DbStaffInvitationRow>(
    await db.rpc('rpc_create_staff_invitation', {
      p_restaurant_id: actor.restaurantId,
      p_actor_user_id: actor.userId,
      p_actor_member_id: actor.memberId,
      p_full_name: input.fullName,
      p_email: input.email ? input.email.toLowerCase() : null,
      p_phone: input.phone || null,
      p_role: input.role,
      p_department: input.department || null,
      p_assigned_section: input.assignedSection || null,
      p_permissions: input.permissions,
      p_token_hash: tokenHash,
      p_expires_at: expiresAt.toISOString(),
      p_ip_address: ipAddress ?? null,
    }),
    'rpc_create_staff_invitation'
  );

  const invitation = mapInvitation(createdRow);
  const inviteUrl = `${appOrigin.replace(/\/$/, '')}/invite/${rawToken}`;

  let emailResult: { sent: boolean; reason?: string } = { sent: false, reason: 'NO_EMAIL_PROVIDED' };
  if (input.email) {
    emailResult = await sendStaffInvitationEmail({
      to: input.email,
      staffName: input.fullName,
      restaurantName: restaurant.name,
      role: input.role,
      inviterName: actor.fullName || 'Restaurant Admin',
      inviteUrl,
      expiresAtIso: expiresAt.toISOString(),
    });
  }

  return {
    invitation,
    inviteUrl,
    emailResult,
  };
}

export async function getInvitationPreview(rawToken: string) {
  const db = requireSupabaseDb();
  const tokenHash = hashToken(rawToken);

  const invRow = unwrapMaybe(
    await db
      .from('staff_invitations')
      .select('*')
      .eq('invitation_token_hash', tokenHash)
      .maybeSingle<DbStaffInvitationRow>(),
    'getInvitationPreview'
  );

  if (!invRow) {
    return null;
  }

  const rest = unwrapMaybe(
    await db
      .from('restaurants')
      .select('id, name, slug')
      .eq('id', invRow.restaurant_id)
      .maybeSingle<Pick<DbRestaurantRow, 'id' | 'name' | 'slug'>>(),
    'getInvitationPreviewRestaurant'
  );

  if (!rest) return null;

  const inv = mapInvitation(invRow);
  const isExpired = new Date(inv.expiresAt).getTime() < Date.now();
  return {
    id: inv.id,
    restaurantId: inv.restaurantId,
    restaurantName: rest.name,
    restaurantSlug: rest.slug,
    fullName: inv.fullName,
    email: inv.email,
    phone: inv.phone,
    role: inv.role,
    department: inv.department,
    status: inv.status,
    expiresAt: inv.expiresAt,
    isExpired,
    effectiveStatus: isExpired && inv.status === 'PENDING' ? 'EXPIRED' : inv.status,
  };
}

export async function acceptStaffInvitation(
  rawToken: string,
  user: AuthenticatedUser,
  ipAddress?: string | null
) {
  const db = requireSupabaseDb();
  const tokenHash = hashToken(rawToken);

  const rpcRes = unwrapData<{
    outcome: 'EXPIRED' | 'ACCEPTED';
    member?: DbRestaurantMemberRow;
    role?: MemberRole;
    restaurantId?: string;
  }>(
    await db.rpc('rpc_accept_staff_invitation', {
      p_token_hash: tokenHash,
      p_user_id: user.id,
      p_user_email: user.email,
      p_user_full_name: user.fullName || '',
      p_user_phone: user.phone || '',
      p_email_confirmed: Boolean(user.emailConfirmedAt),
      p_ip_address: ipAddress ?? null,
    }),
    'rpc_accept_staff_invitation'
  );

  if (rpcRes.outcome === 'EXPIRED' || !rpcRes.member || !rpcRes.role || !rpcRes.restaurantId) {
    throw new DomainError('This invitation has expired. Request a new one from your manager.', 410);
  }

  await setActiveRestaurantCookie(rpcRes.restaurantId);
  return {
    member: mapMember(rpcRes.member),
    role: rpcRes.role,
    restaurantId: rpcRes.restaurantId,
    redirectTo: getPortalRouteForRole(rpcRes.role),
  };
}

export async function updateStaffMember(
  actor: ActiveMembershipContext,
  memberId: string,
  rawInput: unknown,
  ipAddress?: string | null
) {
  const parsed = staffUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid update input', 400);
  }
  const input = parsed.data;
  const db = requireSupabaseDb();

  const target = unwrapMaybe(
    await db
      .from('restaurant_members')
      .select('*')
      .eq('id', memberId)
      .eq('restaurant_id', actor.restaurantId)
      .maybeSingle<DbRestaurantMemberRow>(),
    'findTargetMember'
  );

  if (!target) {
    throw new DomainError('Staff member not found.', 404);
  }

  if (!canManageMember(actor.role, target.role)) {
    throw new DomainError(`Cannot manage a ${target.role} member.`, 403);
  }

  if (input.role && !canInviteRole(actor.role, input.role)) {
    throw new DomainError(`Cannot assign role ${input.role}.`, 403);
  }

  if (input.permissions && !canAssignPermissions(actor.role, actor.permissions, input.permissions)) {
    throw new DomainError('Cannot assign permissions beyond your own.', 403);
  }

  if (target.id === actor.memberId && input.status && input.status !== 'ACTIVE') {
    throw new DomainError('You cannot suspend or revoke your own membership.', 400);
  }

  const updatedRow = unwrapData<DbRestaurantMemberRow>(
    await db.rpc('rpc_update_staff_member', {
      p_restaurant_id: actor.restaurantId,
      p_actor_user_id: actor.userId,
      p_actor_member_id: actor.memberId,
      p_target_member_id: target.id,
      p_target_user_id: target.user_id,
      p_full_name: input.fullName ?? null,
      p_role: input.role ?? null,
      p_department: input.department !== undefined ? input.department : null,
      p_update_department: input.department !== undefined,
      p_assigned_section: input.assignedSection !== undefined ? input.assignedSection : null,
      p_update_section: input.assignedSection !== undefined,
      p_permissions: input.permissions ?? null,
      p_status: input.status ?? null,
      p_audit_metadata: input as Record<string, unknown>,
      p_ip_address: ipAddress ?? null,
    }),
    'rpc_update_staff_member'
  );

  return mapMember(updatedRow);
}

export async function setStaffPin(
  actor: ActiveMembershipContext,
  memberId: string,
  rawInput: unknown,
  ipAddress?: string | null
) {
  const parsed = setStaffPinSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainError(parsed.error.issues[0]?.message || 'Invalid PIN format', 400);
  }
  const db = requireSupabaseDb();

  const target = unwrapMaybe(
    await db
      .from('restaurant_members')
      .select('id, role')
      .eq('id', memberId)
      .eq('restaurant_id', actor.restaurantId)
      .maybeSingle<Pick<DbRestaurantMemberRow, 'id' | 'role'>>(),
    'findTargetPinMember'
  );

  if (!target) {
    throw new DomainError('Staff member not found.', 404);
  }

  if (target.id !== actor.memberId && !canManageMember(actor.role, target.role)) {
    throw new DomainError('Not authorized to set PIN for this staff member.', 403);
  }

  const pinHash = hashPin(parsed.data.pin);

  unwrapVoid(
    await db.rpc('rpc_set_staff_pin', {
      p_restaurant_id: actor.restaurantId,
      p_actor_user_id: actor.userId,
      p_actor_member_id: actor.memberId,
      p_target_member_id: target.id,
      p_pin_hash: pinHash,
      p_ip_address: ipAddress ?? null,
    }),
    'rpc_set_staff_pin'
  );
}

export async function revokeInvitation(
  actor: ActiveMembershipContext,
  invitationId: string,
  ipAddress?: string | null
) {
  const db = requireSupabaseDb();
  const inv = unwrapMaybe(
    await db
      .from('staff_invitations')
      .select('id, role')
      .eq('id', invitationId)
      .eq('restaurant_id', actor.restaurantId)
      .maybeSingle<Pick<DbStaffInvitationRow, 'id' | 'role'>>(),
    'findInvitationToRevoke'
  );

  if (!inv) {
    throw new DomainError('Invitation not found.', 404);
  }
  if (!canInviteRole(actor.role, inv.role)) {
    throw new DomainError('Not authorized to revoke this invitation.', 403);
  }

  unwrapVoid(
    await db
      .from('staff_invitations')
      .update({ status: 'REVOKED', updated_at: new Date().toISOString() })
      .eq('id', inv.id),
    'revokeInvitationUpdate'
  );

  unwrapVoid(
    await db.from('staff_audit_logs').insert({
      restaurant_id: actor.restaurantId,
      actor_user_id: actor.userId,
      actor_member_id: actor.memberId,
      action: 'STAFF_INVITATION_REVOKED',
      entity_type: 'staff_invitation',
      entity_id: inv.id,
      ip_address: ipAddress ?? null,
    }),
    'revokeInvitationAudit'
  );
}
