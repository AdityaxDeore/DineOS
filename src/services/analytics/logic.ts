export interface AnalyticsOrderRow {
  id: string;
  status: string;
  totalAmountPaise: number;
  paymentStatus: string;
  createdAt: Date | string;
}

export interface AnalyticsOrderItemRow {
  orderId: string;
  menuItemId: string | null;
  itemNameSnapshot: string;
  categoryName: string | null;
  quantity: number;
  totalPricePaise: number;
}

export interface AnalyticsPaymentRow {
  id: string;
  orderId: string;
  amountPaise: number;
  refundedAmountPaise: number;
  method: string;
  status: string;
  confirmedAt: Date | string | null;
  createdAt: Date | string;
}

export interface AnalyticsInput {
  orders: AnalyticsOrderRow[];
  orderItems: AnalyticsOrderItemRow[];
  payments: AnalyticsPaymentRow[];
  lowStockCount: number;
  feedbackRatings: number[];
}

export function aggregateRestaurantAnalytics(input: AnalyticsInput) {
  const verifiedPayments = input.payments.filter((p) => p.status === 'SUCCESS');
  const verifiedRevenuePaise = verifiedPayments.reduce(
    (sum, p) => sum + Math.max(0, p.amountPaise - (p.refundedAmountPaise || 0)),
    0
  );

  const validOrders = input.orders.filter((o) => o.status !== 'CANCELLED');
  const completedOrders = input.orders.filter((o) =>
    ['SERVED', 'COMPLETED'].includes(o.status)
  ).length;
  const cancelledOrders = input.orders.filter((o) => o.status === 'CANCELLED').length;
  const pendingOrdersCount = input.orders.filter((o) =>
    ['PLACED', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status)
  ).length;

  const pendingPaymentOrders = validOrders.filter((o) => o.paymentStatus !== 'SUCCESS');
  const pendingPaymentsCount = pendingPaymentOrders.length;
  const pendingPaymentsAmountPaise = pendingPaymentOrders.reduce(
    (sum, o) => sum + o.totalAmountPaise,
    0
  );

  const validOrderValueSum = validOrders.reduce((s, o) => s + o.totalAmountPaise, 0);
  const averageOrderValuePaise =
    validOrders.length > 0 ? Math.round(validOrderValueSum / validOrders.length) : 0;

  const averageRating =
    input.feedbackRatings.length > 0
      ? Number(
          (
            input.feedbackRatings.reduce((s, r) => s + r, 0) / input.feedbackRatings.length
          ).toFixed(2)
        )
      : null;

  // Revenue & Orders over time (YYYY-MM-DD)
  const dayRevenueMap = new Map<string, number>();
  for (const p of verifiedPayments) {
    const dt = new Date(p.confirmedAt || p.createdAt);
    const key = dt.toISOString().slice(0, 10);
    const net = Math.max(0, p.amountPaise - (p.refundedAmountPaise || 0));
    dayRevenueMap.set(key, (dayRevenueMap.get(key) ?? 0) + net);
  }

  const dayOrdersMap = new Map<string, number>();
  const peakHoursCounts = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0 }));

  for (const o of validOrders) {
    const dt = new Date(o.createdAt);
    const key = dt.toISOString().slice(0, 10);
    dayOrdersMap.set(key, (dayOrdersMap.get(key) ?? 0) + 1);
    const hour = dt.getHours();
    if (peakHoursCounts[hour]) peakHoursCounts[hour].orders += 1;
  }

  const allDays = Array.from(new Set([...dayRevenueMap.keys(), ...dayOrdersMap.keys()])).sort();
  const seriesOverTime = allDays.map((date) => ({
    date,
    revenuePaise: dayRevenueMap.get(date) ?? 0,
    ordersCount: dayOrdersMap.get(date) ?? 0,
  }));

  // Payment method distribution (verified payments only)
  const methodMap = new Map<string, { method: string; count: number; amountPaise: number }>();
  for (const p of verifiedPayments) {
    const net = Math.max(0, p.amountPaise - (p.refundedAmountPaise || 0));
    const entry = methodMap.get(p.method) ?? { method: p.method, count: 0, amountPaise: 0 };
    entry.count += 1;
    entry.amountPaise += net;
    methodMap.set(p.method, entry);
  }

  // Popular items & category performance (from non-cancelled orders)
  const validOrderIdSet = new Set(validOrders.map((o) => o.id));
  const itemAgg = new Map<string, { name: string; quantity: number; revenuePaise: number }>();
  const catAgg = new Map<string, { category: string; quantity: number; revenuePaise: number }>();

  for (const item of input.orderItems) {
    if (!validOrderIdSet.has(item.orderId)) continue;
    const itemKey = item.menuItemId || item.itemNameSnapshot;
    const iEntry = itemAgg.get(itemKey) ?? {
      name: item.itemNameSnapshot,
      quantity: 0,
      revenuePaise: 0,
    };
    iEntry.quantity += item.quantity;
    iEntry.revenuePaise += item.totalPricePaise;
    itemAgg.set(itemKey, iEntry);

    const catName = item.categoryName || 'Uncategorized';
    const cEntry = catAgg.get(catName) ?? {
      category: catName,
      quantity: 0,
      revenuePaise: 0,
    };
    cEntry.quantity += item.quantity;
    cEntry.revenuePaise += item.totalPricePaise;
    catAgg.set(catName, cEntry);
  }

  const popularMenuItems = Array.from(itemAgg.values())
    .sort((a, b) => b.quantity - a.quantity || b.revenuePaise - a.revenuePaise)
    .slice(0, 8);

  const categoryPerformance = Array.from(catAgg.values()).sort(
    (a, b) => b.revenuePaise - a.revenuePaise
  );

  return {
    verifiedRevenuePaise,
    totalOrders: input.orders.length,
    validOrdersCount: validOrders.length,
    completedOrders,
    cancelledOrders,
    averageOrderValuePaise,
    pendingOrdersCount,
    pendingPaymentsCount,
    pendingPaymentsAmountPaise,
    lowStockCount: input.lowStockCount,
    averageRating,
    feedbackCount: input.feedbackRatings.length,
    seriesOverTime,
    paymentMethodDistribution: Array.from(methodMap.values()),
    popularMenuItems,
    peakHours: peakHoursCounts,
    categoryPerformance,
  };
}

export type AnalyticsReport = ReturnType<typeof aggregateRestaurantAnalytics>;

// Quote when needed, and neutralise leading =/+/-/@ so a dish or category
// name can't turn into a spreadsheet formula when the file is opened.
function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const csvRow = (cells: Array<string | number | null | undefined>) => cells.map(csvCell).join(',');
// Money stays as plain 2dp rupees (from the source paise), not the formatted
// display string, so spreadsheets can sum it.
const rupees = (paise: number) => (paise / 100).toFixed(2);

/**
 * CSV for the analytics report the dashboard is already showing, so the
 * export inherits the active date range and restaurant scope of that fetch.
 * Empty sections still emit their headers instead of erroring.
 */
export function buildAnalyticsCsv(report: AnalyticsReport, rangeLabel: string): string {
  const lines: string[] = [
    csvRow(['DineOS analytics export']),
    csvRow(['Range', rangeLabel]),
    '',
    csvRow(['Summary']),
    csvRow(['Metric', 'Value']),
    csvRow(['Verified revenue (INR)', rupees(report.verifiedRevenuePaise)]),
    csvRow(['Total orders', report.totalOrders]),
    csvRow(['Valid orders', report.validOrdersCount]),
    csvRow(['Completed orders', report.completedOrders]),
    csvRow(['Cancelled orders', report.cancelledOrders]),
    csvRow(['Average order value (INR)', rupees(report.averageOrderValuePaise)]),
    csvRow(['Pending orders', report.pendingOrdersCount]),
    csvRow(['Pending payments', report.pendingPaymentsCount]),
    csvRow(['Pending payments amount (INR)', rupees(report.pendingPaymentsAmountPaise)]),
    csvRow(['Low-stock items', report.lowStockCount]),
    csvRow(['Average rating', report.averageRating]),
    csvRow(['Feedback count', report.feedbackCount]),
    '',
    csvRow(['Revenue and orders by day']),
    csvRow(['Date', 'Revenue (INR)', 'Orders']),
    ...report.seriesOverTime.map((d) => csvRow([d.date, rupees(d.revenuePaise), d.ordersCount])),
    '',
    csvRow(['Payment methods']),
    csvRow(['Method', 'Count', 'Amount (INR)']),
    ...report.paymentMethodDistribution.map((m) => csvRow([m.method, m.count, rupees(m.amountPaise)])),
    '',
    csvRow(['Popular menu items']),
    csvRow(['Item', 'Quantity', 'Sales (INR)']),
    ...report.popularMenuItems.map((i) => csvRow([i.name, i.quantity, rupees(i.revenuePaise)])),
    '',
    csvRow(['Category performance']),
    csvRow(['Category', 'Units', 'Sales (INR)']),
    ...report.categoryPerformance.map((c) => csvRow([c.category, c.quantity, rupees(c.revenuePaise)])),
    '',
    csvRow(['Peak hours']),
    csvRow(['Hour', 'Orders']),
    ...report.peakHours.map((h) => csvRow([h.hour, h.orders])),
  ];
  return `${lines.join('\r\n')}\r\n`;
}

export function analyticsCsvFilename(rangeLabel: string, exportedAt = new Date()): string {
  const safeRange =
    rangeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'report';
  const day = Number.isNaN(exportedAt.getTime())
    ? 'export'
    : exportedAt.toISOString().slice(0, 10);
  return `dineos-analytics-${safeRange}-${day}.csv`;
}

/**
 * Analytics data tagged with the range it was actually loaded for. Keeping
 * the range with the data (instead of trusting the currently selected range)
 * is what stops a failed reload from exporting the previous range's numbers
 * under the new range's name.
 */
export interface LoadedAnalytics<T> {
  range: string;
  data: T;
}

/**
 * Apply a load result: success replaces the tagged data, failure (non-OK
 * response or a thrown fetch) keeps the previous data for display but leaves
 * its old range tag untouched, so it stays un-exportable for the new range.
 */
export function applyAnalyticsLoadResult<T>(
  previous: LoadedAnalytics<T> | null,
  requestedRange: string,
  result: { ok: true; data: T } | { ok: false }
): LoadedAnalytics<T> | null {
  return result.ok ? { range: requestedRange, data: result.data } : previous;
}

/** Export is only allowed for data that loaded successfully for this range. */
export function canExportAnalytics<T>(
  loaded: LoadedAnalytics<T> | null,
  selectedRange: string,
  loading: boolean
): loaded is LoadedAnalytics<T> {
  return !loading && loaded !== null && loaded.range === selectedRange;
}
