import { describe, expect, it } from 'vitest';
import {
  canTransitionOrderStatus,
  projectOrderForKitchen,
} from '@/services/orders/logic';

describe('Phase 4 — Order Lifecycle RBAC & Kitchen Financial Isolation', () => {
  it('enforces strict role separation between READY (kitchen) and SERVED (waiter)', () => {
    expect(canTransitionOrderStatus('PLACED', 'ACCEPTED', 'KITCHEN')).toEqual({ allowed: true });
    expect(canTransitionOrderStatus('ACCEPTED', 'PREPARING', 'KITCHEN')).toEqual({ allowed: true });
    expect(canTransitionOrderStatus('PREPARING', 'READY', 'KITCHEN')).toEqual({ allowed: true });

    // Kitchen must never mark READY -> SERVED or SERVED -> COMPLETED
    expect(canTransitionOrderStatus('READY', 'SERVED', 'KITCHEN')).toEqual({
      allowed: false,
      reason: expect.stringContaining('KITCHEN is not permitted'),
    });

    // Waiter must never accept/prepare/ready kitchen tickets
    expect(canTransitionOrderStatus('PLACED', 'ACCEPTED', 'WAITER')).toEqual({
      allowed: false,
      reason: expect.stringContaining('WAITER is not permitted'),
    });
    expect(canTransitionOrderStatus('READY', 'SERVED', 'WAITER')).toEqual({ allowed: true });
  });

  it('requires payment settlement before SERVED -> COMPLETED', () => {
    expect(canTransitionOrderStatus('SERVED', 'COMPLETED', 'WAITER', 'PENDING')).toEqual({
      allowed: false,
      reason: expect.stringContaining('payment must be settled'),
    });
    expect(canTransitionOrderStatus('SERVED', 'COMPLETED', 'WAITER', 'SUCCESS')).toEqual({
      allowed: true,
    });
  });

  it('strips all financial and payment fields from kitchen ticket projections and flags overdue tickets', () => {
    const now = Date.now();
    const twentyMinsAgo = new Date(now - 20 * 60_000).toISOString();

    const projected = projectOrderForKitchen(
      {
        id: 'ord-1',
        orderNumber: 105,
        tableNumber: 'A-1',
        tableSection: 'Main Hall',
        status: 'PREPARING',
        specialInstructions: 'Make it extra hot',
        createdAt: twentyMinsAgo,
        updatedAt: twentyMinsAgo,
        subtotalPaise: 50000,
        taxAmountPaise: 2500,
        serviceChargePaise: 0,
        discountAmountPaise: 0,
        totalAmountPaise: 52500,
        paymentStatus: 'PENDING',
        preferredPaymentMethod: 'CASH',
        items: [
          {
            id: 'oi-1',
            itemNameSnapshot: 'Butter Chicken',
            quantity: 2,
            customizationSnapshot: [],
            specialInstructions: null,
          },
        ],
      },
      15,
      now
    );

    expect(projected.isOverdue).toBe(true);
    expect(projected.orderNumber).toBe(105);
    expect('totalAmountPaise' in projected).toBe(false);
    expect('subtotalPaise' in projected).toBe(false);
    expect('taxAmountPaise' in projected).toBe(false);
    expect('paymentStatus' in projected).toBe(false);
  });
});
