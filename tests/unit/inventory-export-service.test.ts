import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Service-level tests for the inventory CSV exports (#28). The database is an
 * in-memory fake that applies the same eq/gte/lte/in/range filters the
 * service sends, so tenant scoping, date filtering and paging are checked
 * against what the queries actually ask for.
 */

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  queries: [] as Array<{ table: string; filters: string[] }>,
}));

function fakeDb() {
  return {
    from(table: string) {
      const filters: string[] = [];
      let predicates: Array<(row: Row) => boolean> = [];
      let window: [number, number] | null = null;
      const builder = {
        select: () => builder,
        eq(column: string, value: unknown) {
          filters.push(`eq:${column}=${String(value)}`);
          predicates.push((r) => r[column] === value);
          return builder;
        },
        gte(column: string, value: string) {
          filters.push(`gte:${column}=${value}`);
          predicates.push((r) => String(r[column]) >= value);
          return builder;
        },
        lte(column: string, value: string) {
          filters.push(`lte:${column}=${value}`);
          predicates.push((r) => String(r[column]) <= value);
          return builder;
        },
        in(column: string, values: unknown[]) {
          filters.push(`in:${column}`);
          predicates.push((r) => values.includes(r[column]));
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        range(from: number, to: number) {
          window = [from, to];
          return builder;
        },
        async returns() {
          state.queries.push({ table, filters: [...filters] });
          let rows = (state.tables[table] ?? []).filter((r) => predicates.every((p) => p(r)));
          // Like PostgREST's max-rows, an unpaged select only returns the first 1000.
          rows = window ? rows.slice(window[0], window[1] + 1) : rows.slice(0, 1000);
          predicates = [];
          return { data: rows, error: null };
        },
      };
      return builder;
    },
  };
}

vi.mock('@/lib/db', () => ({
  requireSupabaseDb: () => fakeDb(),
  unwrapList: (result: { data: unknown[] | null }) => result.data ?? [],
  unwrapData: (result: { data: unknown }) => result.data,
}));

vi.mock('@/services/analytics', () => ({
  getRestaurantTimeZone: vi.fn(async () => 'Asia/Kolkata'),
}));

vi.mock('@/services/alerts', () => ({ createOrTouchAlert: vi.fn() }));

import { exportStockMovementsCsv, exportStockOverviewCsv } from '@/services/inventory';
import { DomainError } from '@/lib/errors';

const movement = (id: string, restaurantId: string, createdAt: string, extra: Row = {}): Row => ({
  id,
  restaurant_id: restaurantId,
  ingredient_id: 'ing-1',
  movement_type: 'RESTOCK',
  quantity_delta: '1.000',
  balance_after: '1.000',
  reference_order_id: null,
  idempotency_key: null,
  notes: null,
  performed_by: null,
  created_at: createdAt,
  ...extra,
});

const dataLines = (csv: string) => csv.trimEnd().split('\r\n').slice(1);

beforeEach(() => {
  state.queries = [];
  state.tables = {
    ingredients: [
      { id: 'ing-1', restaurant_id: 'rest-1', name: 'Paneer', sku: 'PN-1', unit: 'kg', is_active: true, cost_per_unit_paise: 0, supplier: 'Amul', created_at: '', updated_at: '2026-12-01T00:00:00.000Z' },
      { id: 'ing-old', restaurant_id: 'rest-1', name: 'Old Ghee', sku: null, unit: 'l', is_active: false, cost_per_unit_paise: 0, supplier: null, created_at: '', updated_at: '' },
      { id: 'ing-x', restaurant_id: 'rest-2', name: 'Other Place Butter', sku: null, unit: 'kg', is_active: true, cost_per_unit_paise: 0, supplier: null, created_at: '', updated_at: '' },
    ],
    inventory: [
      { id: 'inv-1', restaurant_id: 'rest-1', ingredient_id: 'ing-1', current_quantity: '3.000', low_stock_threshold: '5.000', updated_at: '2026-12-20T00:00:00.000Z' },
    ],
    recipes: [],
    recipe_ingredients: [],
    menu_items: [],
    stock_movements: [
      movement('m1', 'rest-1', '2026-11-30T18:00:00.000Z'),
      movement('m2', 'rest-1', '2026-12-01T09:00:00.000Z', { performed_by: 'user-1', notes: 'Delivery' }),
      movement('m3', 'rest-1', '2026-12-02T18:00:00.000Z', { ingredient_id: 'ing-old', movement_type: 'WASTAGE', quantity_delta: '-0.500' }),
      movement('mx', 'rest-2', '2026-12-01T10:00:00.000Z', { ingredient_id: 'ing-x' }),
    ],
    profiles: [{ id: 'user-1', full_name: 'Bhavya', email: 'b@example.com' }],
  };
});

describe('exportStockMovementsCsv', () => {
  it('only exports the active restaurant', async () => {
    const { csv } = await exportStockMovementsCsv('rest-1', {});
    expect(csv).not.toContain('Other Place Butter');
    expect(dataLines(csv)).toHaveLength(3);
    const movementQueries = state.queries.filter((q) => q.table === 'stock_movements');
    expect(movementQueries.length).toBeGreaterThan(0);
    movementQueries.forEach((q) => expect(q.filters).toContain('eq:restaurant_id=rest-1'));
    state.queries
      .filter((q) => q.table === 'ingredients')
      .forEach((q) => expect(q.filters).toContain('eq:restaurant_id=rest-1'));
  });

  it('keeps names of inactive ingredients and resolves the actor', async () => {
    const { csv } = await exportStockMovementsCsv('rest-1', {});
    const lines = dataLines(csv);
    expect(lines[1]).toContain(',Paneer,PN-1,kg,RESTOCK,1.000,1.000,Delivery,Bhavya');
    expect(lines[2]).toContain(',Old Ghee,,l,WASTAGE,-0.500,1.000,,System');
  });

  it('filters by restaurant-local calendar days', async () => {
    // 2026-12-01 in Asia/Kolkata starts at 2026-11-30T18:30Z, so m1 (18:00Z) is
    // the day before and m3 (2026-12-02T18:00Z) is still Dec 2 locally.
    const { csv, filename } = await exportStockMovementsCsv('rest-1', {
      from: '2026-12-01',
      to: '2026-12-01',
    });
    const lines = dataLines(csv);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('2026-12-01T09:00:00.000Z');
    expect(filename).toBe('dineos-stock-movements-2026-12-01-to-2026-12-01.csv');
  });

  it('rejects an invalid range with a 400', async () => {
    await expect(
      exportStockMovementsCsv('rest-1', { from: '2026-12-05', to: '2026-12-01' })
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(exportStockMovementsCsv('rest-1', { from: '2026-12-05' })).rejects.toBeInstanceOf(
      DomainError
    );
  });

  it('exports just the header for an empty range', async () => {
    const { csv } = await exportStockMovementsCsv('rest-1', { from: '2025-01-01', to: '2025-01-02' });
    expect(dataLines(csv)).toHaveLength(0);
    expect(csv.startsWith('Timestamp (UTC),Ingredient')).toBe(true);
  });

  it('reads past the first page of a long history', async () => {
    state.tables.stock_movements = Array.from({ length: 2345 }, (_, i) =>
      movement(`m${i}`, 'rest-1', new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString())
    );
    const { csv } = await exportStockMovementsCsv('rest-1', {});
    expect(dataLines(csv)).toHaveLength(2345);
  });
});

describe('exportStockOverviewCsv', () => {
  it('exports the active restaurant stock with quantities and thresholds', async () => {
    const { csv, filename } = await exportStockOverviewCsv(
      'rest-1',
      new Date('2026-12-21T08:00:00.000Z')
    );
    const lines = dataLines(csv);
    expect(lines).toEqual(['Paneer,PN-1,kg,Amul,3,5,Yes,2026-12-20T00:00:00.000Z']);
    expect(filename).toBe('dineos-stock-overview-2026-12-21.csv');
  });
});
