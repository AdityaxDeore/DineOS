import { describe, expect, it } from 'vitest';
import {
  STOCK_MOVEMENT_HEADER,
  STOCK_OVERVIEW_HEADER,
  buildStockMovementsCsv,
  buildStockOverviewCsv,
  csvCell,
  fetchAllPages,
  inventoryCsvFilename,
  resolveMovementExportRange,
} from '@/services/inventory/export';
import { DomainError } from '@/lib/errors';

const stockRow = (overrides: Partial<Parameters<typeof buildStockOverviewCsv>[0][number]> = {}) => ({
  name: 'Paneer',
  sku: 'PN-1',
  unit: 'kg',
  supplier: 'Amul',
  currentQuantity: 4.5,
  lowStockThreshold: 2,
  isLowStock: false,
  updatedAt: '2026-12-20T10:00:00.000Z',
  ...overrides,
});

const movementRow = (
  overrides: Partial<Parameters<typeof buildStockMovementsCsv>[0][number]> = {}
) => ({
  createdAt: '2026-12-20T10:00:00.000Z',
  ingredientName: 'Paneer',
  sku: 'PN-1',
  unit: 'kg',
  movementType: 'WASTAGE',
  quantityDelta: '-0.500',
  balanceAfter: '4.000',
  notes: null,
  actor: 'Bhavya',
  ...overrides,
});

describe('csvCell', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('Paneer, fresh')).toBe('"Paneer, fresh"');
    expect(csvCell('5" tray')).toBe('"5"" tray"');
    expect(csvCell('line one\nline two')).toBe('"line one\nline two"');
    expect(csvCell('carriage\rreturn')).toBe('"carriage\rreturn"');
  });

  it('neutralises text that a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('+1 crate')).toBe("'+1 crate");
    expect(csvCell('-spoiled')).toBe("'-spoiled");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tcmd')).toBe("'\tcmd");
  });

  it('keeps numbers numeric, including negative deltas', () => {
    expect(csvCell('-0.500')).toBe('-0.500');
    expect(csvCell(-2)).toBe('-2');
    expect(csvCell('12.250')).toBe('12.250');
  });

  it('writes null as an empty cell and booleans as Yes/No', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(true)).toBe('Yes');
    expect(csvCell(false)).toBe('No');
  });
});

describe('buildStockOverviewCsv', () => {
  it('exports only the header row when there are no ingredients', () => {
    expect(buildStockOverviewCsv([])).toBe(`${STOCK_OVERVIEW_HEADER.join(',')}\r\n`);
  });

  it('writes one row per ingredient with the requested columns', () => {
    const csv = buildStockOverviewCsv([
      stockRow(),
      stockRow({ name: 'Basmati, aged', sku: null, supplier: null, currentQuantity: 1, isLowStock: true }),
    ]);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe(
      'Ingredient,SKU,Unit,Supplier,Current quantity,Low-stock threshold,Low stock,Last updated (UTC)'
    );
    expect(lines[1]).toBe('Paneer,PN-1,kg,Amul,4.5,2,No,2026-12-20T10:00:00.000Z');
    expect(lines[2]).toBe('"Basmati, aged",,kg,,1,2,Yes,2026-12-20T10:00:00.000Z');
  });

  it('protects supplier and name fields from formula injection', () => {
    const csv = buildStockOverviewCsv([stockRow({ name: '=cmd()', supplier: '@evil' })]);
    expect(csv).toContain("'=cmd(),PN-1,kg,'@evil");
  });
});

describe('buildStockMovementsCsv', () => {
  it('exports only the header row when there are no movements', () => {
    expect(buildStockMovementsCsv([])).toBe(`${STOCK_MOVEMENT_HEADER.join(',')}\r\n`);
  });

  it('writes deltas, balances, notes and actor', () => {
    const csv = buildStockMovementsCsv([
      movementRow(),
      movementRow({ movementType: 'RESTOCK', quantityDelta: '2.000', notes: 'Delivery, invoice "42"', actor: 'System' }),
    ]);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe(
      'Timestamp (UTC),Ingredient,SKU,Unit,Movement type,Quantity delta,Balance after,Notes,Actor'
    );
    expect(lines[1]).toBe('2026-12-20T10:00:00.000Z,Paneer,PN-1,kg,WASTAGE,-0.500,4.000,,Bhavya');
    expect(lines[2]).toBe(
      '2026-12-20T10:00:00.000Z,Paneer,PN-1,kg,RESTOCK,2.000,4.000,"Delivery, invoice ""42""",System'
    );
  });

  it('neutralises a note that starts with a formula character', () => {
    const csv = buildStockMovementsCsv([movementRow({ notes: '-1+1' })]);
    expect(csv).toContain(",'-1+1,");
  });
});

describe('resolveMovementExportRange', () => {
  it('treats no dates as the whole history', () => {
    expect(resolveMovementExportRange({})).toEqual({ ok: true, range: null });
    expect(resolveMovementExportRange({ from: ' ', to: '' })).toEqual({ ok: true, range: null });
  });

  it('covers whole restaurant-local days for a valid range', () => {
    const result = resolveMovementExportRange(
      { from: '2026-12-01', to: '2026-12-02' },
      { timeZone: 'Asia/Kolkata' }
    );
    expect(result.ok).toBe(true);
    if (!result.ok || !result.range) throw new Error('expected a range');
    // Midnight IST is 18:30 UTC the day before.
    expect(result.range.from.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(result.range.to.toISOString()).toBe('2026-12-02T18:29:59.999Z');
    expect(result.range.fromDate).toBe('2026-12-01');
    expect(result.range.toDate).toBe('2026-12-02');
  });

  it('rejects one date without the other, bad dates and reversed ranges', () => {
    expect(resolveMovementExportRange({ from: '2026-12-01' }).ok).toBe(false);
    expect(resolveMovementExportRange({ to: '2026-12-01' }).ok).toBe(false);
    expect(resolveMovementExportRange({ from: '2026-02-30', to: '2026-03-01' }).ok).toBe(false);
    expect(resolveMovementExportRange({ from: '2026-12-05', to: '2026-12-01' }).ok).toBe(false);
  });
});

describe('inventoryCsvFilename', () => {
  const exportedAt = new Date('2026-12-21T08:00:00.000Z');

  it('names the stock overview by export day', () => {
    expect(inventoryCsvFilename('stock', { exportedAt })).toBe('dineos-stock-overview-2026-12-21.csv');
  });

  it('names a movement export by its range, or as the full history', () => {
    expect(
      inventoryCsvFilename('movements', {
        range: { fromDate: '2026-12-01', toDate: '2026-12-20' },
        exportedAt,
      })
    ).toBe('dineos-stock-movements-2026-12-01-to-2026-12-20.csv');
    expect(inventoryCsvFilename('movements', { range: null, exportedAt })).toBe(
      'dineos-stock-movements-all-2026-12-21.csv'
    );
  });
});

describe('fetchAllPages', () => {
  const pagedSource = (total: number) => {
    const calls: Array<[number, number]> = [];
    const fetchPage = async (offset: number, limit: number) => {
      calls.push([offset, limit]);
      return Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => offset + i);
    };
    return { calls, fetchPage };
  };

  it('reads every page instead of stopping at the first one', async () => {
    const { calls, fetchPage } = pagedSource(2500);
    const rows = await fetchAllPages(fetchPage, { pageSize: 1000 });
    expect(rows).toHaveLength(2500);
    expect(rows[2499]).toBe(2499);
    expect(calls).toEqual([
      [0, 1000],
      [1000, 1000],
      [2000, 1000],
    ]);
  });

  it('asks once more when the last page is exactly full', async () => {
    const { calls, fetchPage } = pagedSource(2000);
    expect(await fetchAllPages(fetchPage, { pageSize: 1000 })).toHaveLength(2000);
    expect(calls).toHaveLength(3);
  });

  it('returns an empty list for an empty source', async () => {
    const { fetchPage } = pagedSource(0);
    expect(await fetchAllPages(fetchPage, { pageSize: 1000 })).toEqual([]);
  });

  it('fails loudly instead of truncating when there are too many rows', async () => {
    const { fetchPage } = pagedSource(25);
    await expect(fetchAllPages(fetchPage, { pageSize: 10, maxRows: 20 })).rejects.toBeInstanceOf(
      DomainError
    );
    await expect(fetchAllPages(fetchPage, { pageSize: 10, maxRows: 20 })).rejects.toMatchObject({
      statusCode: 413,
    });
  });
});
