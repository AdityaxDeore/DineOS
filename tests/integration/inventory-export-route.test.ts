import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Route tests for GET /api/admin/inventory/export (#28). Auth and the
 * inventory service are mocked; the handler, permission check arguments,
 * response headers and jsonError mapping are real.
 */

const mocks = vi.hoisted(() => ({
  requireRestaurantAccess: vi.fn(),
  exportStockOverviewCsv: vi.fn(),
  exportStockMovementsCsv: vi.fn(),
}));

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) =>
      new Response(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  },
}));

vi.mock('@/lib/auth/session', () => {
  class AuthError extends Error {
    readonly statusCode: number;
    constructor(message: string, statusCode = 401) {
      super(message);
      this.name = 'AuthError';
      this.statusCode = statusCode;
    }
  }
  return { AuthError, requireRestaurantAccess: mocks.requireRestaurantAccess };
});

vi.mock('@/services/inventory', () => ({
  exportStockOverviewCsv: mocks.exportStockOverviewCsv,
  exportStockMovementsCsv: mocks.exportStockMovementsCsv,
}));

import { AuthError } from '@/lib/auth/session';
import { DomainError } from '@/lib/errors';
import { PERMISSIONS } from '@/lib/permissions/rbac';
import { GET } from '@/app/api/admin/inventory/export/route';

const req = (query: string) => new Request(`http://localhost/api/admin/inventory/export${query}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.requireRestaurantAccess.mockResolvedValue({ restaurantId: 'rest-1', role: 'MANAGER' });
});

describe('GET /api/admin/inventory/export', () => {
  it('requires an owner or manager with inventory view permission', async () => {
    mocks.exportStockOverviewCsv.mockResolvedValue({ csv: 'h\r\n', filename: 'f.csv' });
    await GET(req('?type=stock'));
    expect(mocks.requireRestaurantAccess).toHaveBeenCalledWith(
      ['OWNER', 'MANAGER'],
      PERMISSIONS.INVENTORY_VIEW
    );
  });

  it('downloads the stock overview as a CSV attachment', async () => {
    mocks.exportStockOverviewCsv.mockResolvedValue({
      csv: 'Ingredient\r\nPaneer\r\n',
      filename: 'dineos-stock-overview-2026-12-21.csv',
    });
    const res = await GET(req('?type=stock'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('Content-Disposition')).toBe(
      'attachment; filename="dineos-stock-overview-2026-12-21.csv"'
    );
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toBe('Ingredient\r\nPaneer\r\n');
  });

  it('scopes exports to the actor restaurant, ignoring any restaurant in the query', async () => {
    mocks.exportStockMovementsCsv.mockResolvedValue({ csv: 'h\r\n', filename: 'm.csv' });
    await GET(req('?type=movements&restaurantId=rest-2&from=2026-12-01&to=2026-12-20'));
    expect(mocks.exportStockMovementsCsv).toHaveBeenCalledWith('rest-1', {
      from: '2026-12-01',
      to: '2026-12-20',
    });
  });

  it('passes empty dates through so the service exports the whole history', async () => {
    mocks.exportStockMovementsCsv.mockResolvedValue({ csv: 'h\r\n', filename: 'm.csv' });
    await GET(req('?type=movements'));
    expect(mocks.exportStockMovementsCsv).toHaveBeenCalledWith('rest-1', { from: null, to: null });
  });

  it('rejects an unknown export type with a 400', async () => {
    const res = await GET(req('?type=orders'));
    expect(res.status).toBe(400);
    expect(mocks.exportStockOverviewCsv).not.toHaveBeenCalled();
    expect(mocks.exportStockMovementsCsv).not.toHaveBeenCalled();
  });

  it('maps service errors such as a bad range or a too-large export', async () => {
    mocks.exportStockMovementsCsv.mockRejectedValueOnce(new DomainError('bad range', 400));
    expect((await GET(req('?type=movements&from=x&to=y'))).status).toBe(400);
    mocks.exportStockMovementsCsv.mockRejectedValueOnce(new DomainError('too many rows', 413));
    const res = await GET(req('?type=movements'));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'too many rows' });
  });

  it('returns 403 when the actor lacks access', async () => {
    mocks.requireRestaurantAccess.mockRejectedValue(new AuthError('Missing required permission', 403));
    const res = await GET(req('?type=stock'));
    expect(res.status).toBe(403);
    expect(mocks.exportStockOverviewCsv).not.toHaveBeenCalled();
  });
});
