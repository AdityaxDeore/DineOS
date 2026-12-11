import { describe, expect, it } from 'vitest';
import {
  buildAlertDedupeKey,
  getAlertPriority,
  validateCashConfirmationEligibility,
} from '@/services/orders/logic';

describe('Phase 4 — Cash Confirmation & Floor Alerts', () => {
  it('validates cash confirmation eligibility and rejects cancelled or already settled orders', () => {
    expect(
      validateCashConfirmationEligibility(
        { status: 'CANCELLED', paymentStatus: 'PENDING', totalAmountPaise: 25000 },
        0
      )
    ).toEqual({
      eligible: false,
      reason: expect.stringContaining('cancelled'),
    });

    expect(
      validateCashConfirmationEligibility(
        { status: 'SERVED', paymentStatus: 'SUCCESS', totalAmountPaise: 25000 },
        25000
      )
    ).toEqual({
      eligible: false,
      reason: expect.stringContaining('already settled'),
    });

    expect(
      validateCashConfirmationEligibility(
        { status: 'SERVED', paymentStatus: 'PENDING', totalAmountPaise: 25000 },
        5000
      )
    ).toEqual({
      eligible: true,
      amountToConfirmPaise: 20000,
    });

    expect(
      validateCashConfirmationEligibility(
        { status: 'SERVED', paymentStatus: 'PENDING', totalAmountPaise: 25000 },
        5000,
        30000
      )
    ).toEqual({
      eligible: false,
      reason: expect.stringContaining('exceeds remaining balance'),
    });
  });

  it('builds deterministic deduplication keys and priorities for floor alerts', () => {
    expect(buildAlertDedupeKey('CALL_WAITER', 'sess-123')).toBe('call_waiter:sess-123');
    expect(buildAlertDedupeKey('BILL_REQUEST', 'sess-123')).toBe('bill_request:sess-123');
    expect(getAlertPriority('PAYMENT_FAILED')).toBe('URGENT');
    expect(getAlertPriority('ORDER_READY')).toBe('HIGH');
    expect(getAlertPriority('CALL_WAITER')).toBe('HIGH');
    expect(getAlertPriority('NEW_ORDER')).toBe('MEDIUM');
  });
});
