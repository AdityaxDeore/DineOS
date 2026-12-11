import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generateReceiptPdfBuffer } from '@/lib/receipts/pdf';
import { aggregateRestaurantAnalytics } from '@/services/analytics/logic';
import {
  calculateCustomSplit,
  calculateEqualSplit,
  calculateItemBasedSplit,
  resolveReceiptDocumentType,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '@/services/payments/logic';

describe('Phase 6 — Razorpay Signatures, Bill Splits & Digital Receipts', () => {
  it('verifies Razorpay payment and webhook HMAC-SHA256 signatures and rejects tampering', () => {
    const secret = 'rzp_test_secret_abc123';
    const orderId = 'order_N123456';
    const paymentId = 'pay_P987654';
    const validSig = createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(verifyRazorpayPaymentSignature(orderId, paymentId, validSig, secret)).toBe(true);
    expect(verifyRazorpayPaymentSignature(orderId, paymentId, '0'.repeat(64), secret)).toBe(false);

    const webhookBody = JSON.stringify({ event: 'payment.captured' });
    const whSecret = 'whsec_12345';
    const validWhSig = createHmac('sha256', whSecret).update(webhookBody).digest('hex');
    expect(verifyRazorpayWebhookSignature(webhookBody, validWhSig, whSecret)).toBe(true);
    expect(verifyRazorpayWebhookSignature(webhookBody, 'bad_sig', whSecret)).toBe(false);
  });

  it('computes exact-sum equal, item-based, and custom splits and prevents over-allocation', () => {
    const totals = {
      subtotalPaise: 10000,
      taxAmountPaise: 500,
      serviceChargePaise: 0,
      discountAmountPaise: 0,
      totalAmountPaise: 10501,
    };

    const eq = calculateEqualSplit(totals, ['Ananya', 'Rohan', 'Kabir']);
    expect(eq.reduce((s, p) => s + p.amountDuePaise, 0)).toBe(10501);
    expect(eq.map((p) => p.amountDuePaise)).toEqual([3501, 3500, 3500]);

    const items = [
      { id: 'oi-1', quantity: 2, totalPricePaise: 6000 },
      { id: 'oi-2', quantity: 1, totalPricePaise: 4000 },
    ];

    const itemSplit = calculateItemBasedSplit(totals, items, [
      { participantName: 'Ananya', items: [{ orderItemId: 'oi-1', quantityAllocated: 1 }] },
      {
        participantName: 'Rohan',
        items: [
          { orderItemId: 'oi-1', quantityAllocated: 1 },
          { orderItemId: 'oi-2', quantityAllocated: 1 },
        ],
      },
    ]);
    expect(itemSplit.reduce((s, p) => s + p.amountDuePaise, 0)).toBe(10501);

    expect(() =>
      calculateItemBasedSplit(totals, items, [
        { participantName: 'Ananya', items: [{ orderItemId: 'oi-1', quantityAllocated: 2 }] },
        {
          participantName: 'Rohan',
          items: [
            { orderItemId: 'oi-1', quantityAllocated: 1 },
            { orderItemId: 'oi-2', quantityAllocated: 1 },
          ],
        },
      ])
    ).toThrow(/Over-allocation/);

    expect(() =>
      calculateCustomSplit(totals, [
        { participantName: 'Ananya', amountDuePaise: 5000 },
        { participantName: 'Rohan', amountDuePaise: 5000 },
      ])
    ).toThrow(/exactly equal/);

    const custom = calculateCustomSplit(totals, [
      { participantName: 'Ananya', amountDuePaise: 6000 },
      { participantName: 'Rohan', amountDuePaise: 4501 },
    ]);
    expect(custom.reduce((s, p) => s + p.amountDuePaise, 0)).toBe(10501);
  });

  it('enforces GST invoice compliance and builds valid PDF receipt buffers', async () => {
    expect(resolveReceiptDocumentType({ gstin: null, legalName: null }, 'PENDING')).toBe(
      'ORDER_CONFIRMATION'
    );
    expect(resolveReceiptDocumentType({ gstin: null, legalName: null }, 'SUCCESS')).toBe(
      'PAYMENT_RECEIPT'
    );
    expect(
      resolveReceiptDocumentType(
        { gstin: '29ABCDE1234F1Z5', legalName: 'Spice Bistro Pvt Ltd' },
        'SUCCESS'
      )
    ).toBe('GST_TAX_INVOICE');

    const pdf = await generateReceiptPdfBuffer({
      receiptNumber: 'RCP-101-A1B2',
      documentType: 'GST_TAX_INVOICE',
      generatedAtIso: new Date().toISOString(),
      snapshot: {
        restaurant: {
          name: 'Spice Bistro',
          legalName: 'Spice Bistro Pvt Ltd',
          gstin: '29ABCDE1234F1Z5',
          address: '42 MG Road, Bangalore',
          phone: '+91 98765 43210',
          currency: 'INR',
        },
        order: { id: 'o1', orderNumber: 101, tableNumber: 'A-1', createdAt: new Date().toISOString() },
        items: [
          {
            name: 'Paneer Tikka',
            quantity: 2,
            unitPricePaise: 24900,
            totalPricePaise: 49800,
            customizations: 'Portion: Regular',
          },
        ],
        financials: {
          subtotalPaise: 49800,
          taxPaise: 2490,
          taxRatePercent: 5,
          serviceChargePaise: 0,
          serviceChargePercent: 0,
          discountPaise: 0,
          totalPaise: 52290,
          paidPaise: 52290,
          paymentMethod: 'UPI',
          paymentStatus: 'SUCCESS',
        },
      },
    });
    expect(pdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});

describe('Phase 5 — Verified Revenue Analytics Aggregation', () => {
  it('counts only SUCCESS payments net of refunds and excludes PENDING/FAILED', () => {
    const now = new Date().toISOString();
    const res = aggregateRestaurantAnalytics({
      orders: [
        { id: 'o1', status: 'COMPLETED', totalAmountPaise: 50000, paymentStatus: 'SUCCESS', createdAt: now },
        { id: 'o2', status: 'SERVED', totalAmountPaise: 30000, paymentStatus: 'PENDING', createdAt: now },
        { id: 'o3', status: 'CANCELLED', totalAmountPaise: 20000, paymentStatus: 'FAILED', createdAt: now },
      ],
      orderItems: [
        { orderId: 'o1', menuItemId: 'm1', itemNameSnapshot: 'Butter Chicken', categoryName: 'Mains', quantity: 2, totalPricePaise: 50000 },
        { orderId: 'o3', menuItemId: 'm2', itemNameSnapshot: 'Naan', categoryName: 'Breads', quantity: 1, totalPricePaise: 20000 },
      ],
      payments: [
        { id: 'p1', orderId: 'o1', amountPaise: 50000, refundedAmountPaise: 10000, method: 'UPI', status: 'SUCCESS', confirmedAt: now, createdAt: now },
        { id: 'p2', orderId: 'o2', amountPaise: 30000, refundedAmountPaise: 0, method: 'CASH', status: 'PENDING', confirmedAt: null, createdAt: now },
      ],
      lowStockCount: 1,
      feedbackRatings: [5, 4],
    });

    expect(res.verifiedRevenuePaise).toBe(40000);
    expect(res.pendingPaymentsCount).toBe(1);
    expect(res.pendingPaymentsAmountPaise).toBe(30000);
    expect(res.popularMenuItems).toHaveLength(1);
    expect(res.averageRating).toBe(4.5);
  });
});
