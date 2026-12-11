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
