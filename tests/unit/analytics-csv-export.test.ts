import { describe, expect, it } from 'vitest';
import {
  aggregateRestaurantAnalytics,
  analyticsCsvFilename,
  buildAnalyticsCsv,
} from '@/services/analytics/logic';

const emptyReport = () =>
  aggregateRestaurantAnalytics({
    orders: [],
    orderItems: [],
    payments: [],
    lowStockCount: 0,
    feedbackRatings: [],
  });

describe('buildAnalyticsCsv', () => {
  it('exports an empty report with headers and zeroed summary, without erroring', () => {
    const csv = buildAnalyticsCsv(emptyReport(), '7d');
    expect(csv).toContain('Range,7d');
    expect(csv).toContain('Verified revenue (INR),0.00');
    expect(csv).toContain('Average rating,');
    expect(csv).toContain('Date,Revenue (INR),Orders');
    expect(csv).toContain('Method,Count,Amount (INR)');
    expect(csv).toContain('Item,Quantity,Sales (INR)');
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('writes source amounts as plain 2dp rupees and keeps dates as-is', () => {
    const report = aggregateRestaurantAnalytics({
      orders: [
        {
          id: 'o1',
          status: 'COMPLETED',
          totalAmountPaise: 12345,
          paymentStatus: 'SUCCESS',
          createdAt: '2026-12-17T10:00:00.000Z',
        },
      ],
      orderItems: [
        {
          orderId: 'o1',
          menuItemId: 'm1',
          itemNameSnapshot: 'Masala Dosa',
          categoryName: 'South Indian',
          quantity: 2,
          totalPricePaise: 12345,
        },
      ],
      payments: [
        {
          id: 'p1',
          orderId: 'o1',
          amountPaise: 12345,
          refundedAmountPaise: 0,
          method: 'UPI',
          status: 'SUCCESS',
          confirmedAt: '2026-12-17T10:05:00.000Z',
          createdAt: '2026-12-17T10:05:00.000Z',
        },
      ],
      lowStockCount: 1,
      feedbackRatings: [5],
    });
    const csv = buildAnalyticsCsv(report, '30d');
    expect(csv).toContain('Range,30d');
    expect(csv).toContain('2026-12-17,123.45,1');
    expect(csv).toContain('UPI,1,123.45');
    expect(csv).toContain('Masala Dosa,2,123.45');
    expect(csv).toContain('South Indian,2,123.45');
    expect(csv).not.toContain('₹');
  });

  it('escapes commas, quotes and newlines, and blocks spreadsheet formulas', () => {
    const report = emptyReport();
    report.popularMenuItems = [
      { name: 'Thali, "special"\nlarge', quantity: 1, revenuePaise: 100 },
      { name: '=2+2', quantity: 1, revenuePaise: 100 },
    ];
    const csv = buildAnalyticsCsv(report, 'today');
    expect(csv).toContain('"Thali, ""special""\nlarge",1,1.00');
    expect(csv).toContain("'=2+2,1,1.00");
  });
});

describe('analyticsCsvFilename', () => {
  it('is descriptive and sanitises the range label', () => {
    expect(analyticsCsvFilename('7d', new Date('2026-12-18T00:00:00.000Z'))).toBe(
      'dineos-analytics-7d-2026-12-18.csv'
    );
    expect(analyticsCsvFilename('Last 7 days!', new Date('2026-12-18T00:00:00.000Z'))).toBe(
      'dineos-analytics-last-7-days-2026-12-18.csv'
    );
  });
});
