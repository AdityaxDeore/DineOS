import { describe, expect, it } from 'vitest';
import {
  PERMISSIONS,
  canAssignPermissions,
  canInviteRole,
  canManageMember,
  getEffectivePermissions,
  getPortalRouteForRole,
  hasPermission,
} from '@/lib/permissions/rbac';
import {
  decryptSecret,
  encryptSecret,
  generateSecureToken,
  hashPin,
  hashToken,
  signPayload,
  verifyPin,
  verifySignedPayload,
} from '@/lib/security/crypto';

describe('Phase 1 — RBAC & Portal Routing', () => {
  it('routes every role to its designated portal', () => {
    expect(getPortalRouteForRole('OWNER')).toBe('/admin');
    expect(getPortalRouteForRole('MANAGER')).toBe('/admin');
    expect(getPortalRouteForRole('KITCHEN')).toBe('/kitchen');
    expect(getPortalRouteForRole('WAITER')).toBe('/staff');
    expect(getPortalRouteForRole('CUSTOMER')).toBe('/customer');
  });

  it('prevents managers from inviting owners/managers or escalating permissions', () => {
    expect(canInviteRole('OWNER', 'OWNER')).toBe(true);
    expect(canInviteRole('OWNER', 'MANAGER')).toBe(true);
    expect(canInviteRole('OWNER', 'CUSTOMER')).toBe(false);

    expect(canInviteRole('MANAGER', 'WAITER')).toBe(true);
    expect(canInviteRole('MANAGER', 'KITCHEN')).toBe(true);
    expect(canInviteRole('MANAGER', 'OWNER')).toBe(false);
    expect(canInviteRole('MANAGER', 'MANAGER')).toBe(false);

    expect(canManageMember('MANAGER', 'OWNER')).toBe(false);
    expect(canManageMember('MANAGER', 'WAITER')).toBe(true);
    expect(canManageMember('WAITER', 'KITCHEN')).toBe(false);

    expect(
      canAssignPermissions('MANAGER', [], [PERMISSIONS.SETTINGS_MANAGE])
    ).toBe(false);
    expect(
      canAssignPermissions('MANAGER', [], [PERMISSIONS.ORDERS_WAITER_UPDATE])
    ).toBe(true);
  });

  it('prevents non-owners from gaining owner-exclusive permissions even via overrides', () => {
    const managerEffective = getEffectivePermissions('MANAGER', [
      PERMISSIONS.SETTINGS_MANAGE,
      PERMISSIONS.STAFF_MANAGE_OWNERS,
    ]);
    expect(managerEffective).not.toContain(PERMISSIONS.SETTINGS_MANAGE);
    expect(managerEffective).not.toContain(PERMISSIONS.STAFF_MANAGE_OWNERS);
    expect(hasPermission('KITCHEN', [], PERMISSIONS.PAYMENTS_VIEW)).toBe(false);
    expect(hasPermission('WAITER', [], PERMISSIONS.MENU_MANAGE)).toBe(false);
  });
});

describe('Phase 1 — Cryptographic Security (PINs, Invites, Cookies, Encryption)', () => {
  it('hashes and verifies 4-6 digit PINs with unique salts and rejects bad formats', () => {
    const hashA = hashPin('4829');
    const hashB = hashPin('4829');
    expect(hashA).not.toBe(hashB); // unique random salt per hash
    expect(verifyPin('4829', hashA)).toBe(true);
    expect(verifyPin('0000', hashA)).toBe(false);
    expect(verifyPin('abcd', hashA)).toBe(false);
    expect(() => hashPin('12')).toThrow();
  });

  it('hashes invitation tokens deterministically via SHA-256 without storing plaintext', () => {
    const raw = generateSecureToken(32);
    expect(raw.length).toBeGreaterThanOrEqual(40);
    const h1 = hashToken(raw);
    const h2 = hashToken(raw);
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    expect(h1).not.toContain(raw);
  });

  it('signs payloads and rejects tampered or expired tokens', () => {
    const token = signPayload({ restaurantId: '111', role: 'WAITER' }, 60);
    const decoded = verifySignedPayload<{ restaurantId: string; role: string }>(token);
    expect(decoded).toEqual({ restaurantId: '111', role: 'WAITER' });

    const tampered = `${token.slice(0, -2)}xx`;
    expect(verifySignedPayload(tampered)).toBeNull();

    const expired = signPayload({ test: true }, -10);
    expect(verifySignedPayload(expired)).toBeNull();
  });

  it('encrypts and decrypts tenant secrets with AES-256-GCM', () => {
    const secret = 'rzp_live_secret_987654321';
    const ciphertext = encryptSecret(secret);
    expect(ciphertext).not.toContain(secret);
    expect(decryptSecret(ciphertext)).toBe(secret);
  });
});
