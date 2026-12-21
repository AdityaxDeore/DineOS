import { DomainError } from '@/lib/errors';
import { resolveAnalyticsRange } from '@/services/analytics/logic';

/**
 * CSV exports for the inventory page (#28): the current stock overview and
 * the stock movement history. Kept free of database access so the CSV shape,
 * escaping and range handling can be unit tested.
 */

/** Rows fetched per page when reading the full movement history. */
export const INVENTORY_EXPORT_PAGE_SIZE = 1000;

/**
 * Upper bound on exported movements. Above this the export fails with a
 * clear error asking for a narrower date range, instead of quietly
 * returning only the first part of the history.
 */
export const MAX_INVENTORY_EXPORT_ROWS = 100_000;

const NUMERIC = /^-?\d+(\.\d+)?$/;

type CsvValue = string | number | boolean | null | undefined;

// Quote when needed, and neutralise text that starts with =, +, -, @, tab or
// CR so an ingredient name, supplier or note can't run as a spreadsheet
// formula. Plain numbers (including negative deltas) stay numeric.
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
  if (typeof value === 'string' && !NUMERIC.test(text) && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const csvRow = (cells: CsvValue[]) => cells.map(csvCell).join(',');
const toCsv = (lines: string[]) => `${lines.join('\r\n')}\r\n`;

export interface StockOverviewExportRow {
  name: string;
  sku: string | null;
  unit: string;
  supplier: string | null;
  currentQuantity: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  updatedAt: string | null;
}

export interface StockMovementExportRow {
  createdAt: string;
  ingredientName: string;
  sku: string | null;
  unit: string;
  movementType: string;
  quantityDelta: string | number;
  balanceAfter: string | number;
  notes: string | null;
  actor: string | null;
}

export const STOCK_OVERVIEW_HEADER = [
  'Ingredient',
  'SKU',
  'Unit',
  'Supplier',
  'Current quantity',
  'Low-stock threshold',
  'Low stock',
  'Last updated (UTC)',
];

export const STOCK_MOVEMENT_HEADER = [
  'Timestamp (UTC)',
  'Ingredient',
  'SKU',
  'Unit',
  'Movement type',
  'Quantity delta',
  'Balance after',
  'Notes',
  'Actor',
];

/** One row per ingredient. An empty list still produces the header row. */
export function buildStockOverviewCsv(rows: StockOverviewExportRow[]): string {
  return toCsv([
    csvRow(STOCK_OVERVIEW_HEADER),
    ...rows.map((r) =>
      csvRow([
        r.name,
        r.sku,
        r.unit,
        r.supplier,
        r.currentQuantity,
        r.lowStockThreshold,
        r.isLowStock,
        r.updatedAt,
      ])
    ),
  ]);
}

/** One row per movement, oldest first. An empty list still produces the header row. */
export function buildStockMovementsCsv(rows: StockMovementExportRow[]): string {
  return toCsv([
    csvRow(STOCK_MOVEMENT_HEADER),
    ...rows.map((r) =>
      csvRow([
        r.createdAt,
        r.ingredientName,
        r.sku,
        r.unit,
        r.movementType,
        String(r.quantityDelta),
        String(r.balanceAfter),
        r.notes,
        r.actor,
      ])
    ),
  ]);
}

export interface MovementExportRange {
  /** Inclusive UTC instants covering the restaurant-local calendar days. */
  from: Date;
  to: Date;
  fromDate: string;
  toDate: string;
}

export type MovementExportRangeResult =
  | { ok: true; range: MovementExportRange | null }
  | { ok: false; error: string };

/**
 * No dates means the whole history. Otherwise both dates are required and
 * are restaurant-local calendar days, validated the same way as the
 * analytics custom range.
 */
export function resolveMovementExportRange(
  params: { from?: string | null; to?: string | null },
  options: { timeZone?: string } = {}
): MovementExportRangeResult {
  const fromDate = params.from?.trim() || '';
  const toDate = params.to?.trim() || '';
  if (!fromDate && !toDate) return { ok: true, range: null };

  const resolved = resolveAnalyticsRange(
    { range: 'custom', from: fromDate || null, to: toDate || null },
    { timeZone: options.timeZone }
  );
  if (!resolved.ok) return { ok: false, error: resolved.error };
  return {
    ok: true,
    range: { from: resolved.range.from, to: resolved.range.to, fromDate, toDate },
  };
}

/**
 * Stable, descriptive filenames, e.g.
 * dineos-stock-overview-2026-12-21.csv
 * dineos-stock-movements-2026-12-01-to-2026-12-21.csv
 * dineos-stock-movements-all-2026-12-21.csv
 */
export function inventoryCsvFilename(
  kind: 'stock' | 'movements',
  options: { range?: { fromDate: string; toDate: string } | null; exportedAt?: Date } = {}
): string {
  if (kind === 'movements' && options.range) {
    return `dineos-stock-movements-${options.range.fromDate}-to-${options.range.toDate}.csv`;
  }
  const exportedAt = options.exportedAt ?? new Date();
  const day = Number.isNaN(exportedAt.getTime()) ? 'export' : exportedAt.toISOString().slice(0, 10);
  return kind === 'stock'
    ? `dineos-stock-overview-${day}.csv`
    : `dineos-stock-movements-all-${day}.csv`;
}

/**
 * Read every page of a query. The database caps each response, so a single
 * select would cut a long history short without any error.
 */
export async function fetchAllPages<T>(
  fetchPage: (offset: number, limit: number) => Promise<T[]>,
  options: { pageSize?: number; maxRows?: number } = {}
): Promise<T[]> {
  const pageSize = options.pageSize ?? INVENTORY_EXPORT_PAGE_SIZE;
  const maxRows = options.maxRows ?? MAX_INVENTORY_EXPORT_ROWS;
  const rows: T[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const page = await fetchPage(offset, pageSize);
    rows.push(...page);
    if (rows.length > maxRows) {
      throw new DomainError(
        `This export has more than ${maxRows.toLocaleString('en-IN')} rows. Choose a shorter date range.`,
        413
      );
    }
    if (page.length < pageSize) return rows;
  }
}
