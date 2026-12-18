import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Checkout-flow coverage for createRazorpayCheckoutOrder(): an invalid
 * order / split-participant combination must be rejected before a Razorpay
 * order is created or a payment record is inserted. Supabase and Razorpay
 * are faked in-memory; the service, validation helper and mappers are real.
 */

type Row = Record<string, unknown>;

const RESTAURANT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_RESTAURANT_ID = '22222222-2222-4222-8222-222222222222';
const ORDER_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ORDER_ID = '44444444-4444-4444-8444-444444444444';
const SPLIT_ID = '55555555-5555-4555-8555-555555555555';
const PARTICIPANT_ID = '66666666-6666-4666-8666-666666666666';
const GUEST_SESSION_ID = 'guest-session-1';

const hoisted = vi.hoisted(() => {
  const tables: Record<string, Row[]> = {};
  const inserts: Array<{ table: string; row: Row }> = [];
  const razorpayCreate = vi.fn(async () => ({ id: 'order_rzp_test_1' }));

  class FakeQuery {
    private filters: Array<[string, unknown]> = [];
    private pendingInsert: Row | null = null;

    constructor(private table: string) {}

    select() {
      return this;
    }

    eq(column: string, value: unknown) {
      this.filters.push([column, value]);
      return this;
    }

    neq() {
      return this;
    }

    order() {
      return this;
    }

    limit() {
      return this;
    }

    insert(row: Row) {
      this.pendingInsert = row;
      inserts.push({ table: this.table, row });
      return this;
    }

    private matchingRows(): Row[] {
      return (tables[this.table] ?? []).filter((row) =>
        this.filters.every(([column, value]) => row[column] === value)
      );
    }

    async maybeSingle() {
      return { data: this.matchingRows()[0] ?? null, error: null };
    }

    async single() {
      if (this.pendingInsert) {
        return {
          data: { id: '77777777-7777-4777-8777-777777777777', ...this.pendingInsert },
          error: null,
        };
      }
      return { data: this.matchingRows()[0] ?? null, error: null };
    }

    async returns() {
      return { data: this.matchingRows(), error: null };
    }
  }

  const db = {
    from: (table: string) => new FakeQuery(table),
  };

  return { tables, inserts, razorpayCreate, db };
});

vi.mock('razorpay', () => ({
  default: class FakeRazorpay {
    orders = { create: hoisted.razorpayCreate };
  },
}));

vi.mock('@/lib/db', () => ({
  requireSupabaseDb: () => hoisted.db,
  unwrapData: (result: { data: unknown; error: unknown }) => {
    if (result.error) throw new Error('fake db error');
    if (result.data === null || result.data === undefined) throw new Error('no data');
    return result.data;
  },
  unwrapList: (result: { data: unknown; error: unknown }) => {
    if (result.error) throw new Error('fake db error');
    return result.data ?? [];
  },
  unwrapMaybe: (result: { data: unknown; error: unknown }) => {
    if (result.error) throw new Error('fake db error');
    return result.data ?? null;
  },
  unwrapVoid: (result: { error: unknown }) => {
    if (result.error) throw new Error('fake db error');
  },
}));

vi.mock('@/services/alerts', () => ({
  createOrTouchAlert: vi.fn(async () => undefined),
}));

vi.mock('@/services/receipts', () => ({
  ensureReceiptForOrder: vi.fn(async () => undefined),
}));

import { createRazorpayCheckoutOrder } from '@/services/payments';

function seedTables(participant: Row, billSplit: Row | null) {
  hoisted.tables.orders = [
    {
      id: ORDER_ID,
      restaurant_id: RESTAURANT_ID,
      table_id: null,
      table_session_id: null,
      customer_id: null,
      guest_session_id: GUEST_SESSION_ID,
      order_number: 42,
      status: 'CONFIRMED',
      subtotal_paise: 10000,
      tax_amount_paise: 0,
      service_charge_paise: 0,
      discount_amount_paise: 0,
      total_amount_paise: 10000,
      payment_status: 'PENDING',
      preferred_payment_method: 'UPI',
      special_instructions: null,
      inventory_deducted_at: null,
      inventory_restored_at: null,
      created_at: '2026-12-18T00:00:00.000Z',
      updated_at: '2026-12-18T00:00:00.000Z',
    },
  ];
  hoisted.tables.restaurants = [
    {
      id: RESTAURANT_ID,
      slug: 'test-restaurant',
      name: 'Test Restaurant',
      logo_url: null,
      cover_image_url: null,
      address: null,
      phone: null,
      email: null,
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      restaurant_type: 'CAFE',
      opening_hours: {},
      tax_config: {},
      payment_config: { allowCash: true, allowOnline: true },
      ordering_preferences: {},
      onboarding_progress: {},
      order_sequence: 42,
      is_active: true,
      created_at: '2026-12-18T00:00:00.000Z',
      updated_at: '2026-12-18T00:00:00.000Z',
    },
  ];
  hoisted.tables.split_participants = [participant];
  hoisted.tables.bill_splits = billSplit ? [billSplit] : [];
  hoisted.tables.payments = [];
}

function participantRow(overrides: Row = {}): Row {
  return {
    id: PARTICIPANT_ID,
    restaurant_id: RESTAURANT_ID,
    bill_split_id: SPLIT_ID,
    participant_name: 'Asha',
    amount_due_paise: 5000,
    amount_paid_paise: 1000,
    payment_status: 'PENDING',
    ...overrides,
  };
}

function billSplitRow(overrides: Row = {}): Row {
  return {
    id: SPLIT_ID,
    restaurant_id: RESTAURANT_ID,
    order_id: ORDER_ID,
    status: 'OPEN',
    ...overrides,
  };
}

function checkout() {
  return createRazorpayCheckoutOrder(
    { orderId: ORDER_ID, splitParticipantId: PARTICIPANT_ID },
    { guestSessionId: GUEST_SESSION_ID }
  );
}

function expectNothingCreated() {
  expect(hoisted.razorpayCreate).not.toHaveBeenCalled();
  expect(hoisted.inserts.filter((i) => i.table === 'payments')).toEqual([]);
}

describe('createRazorpayCheckoutOrder split participant validation', () => {
  beforeEach(() => {
    hoisted.inserts.length = 0;
    hoisted.razorpayCreate.mockClear();
    process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID = 'rzp_test_key';
    process.env.RAZORPAY_KEY_SECRET = 'test_secret';
  });

  it('rejects a participant from a different order in the same restaurant', async () => {
    seedTables(participantRow(), billSplitRow({ order_id: OTHER_ORDER_ID }));

    await expect(checkout()).rejects.toMatchObject({
      message: 'This split participant does not belong to this order.',
      statusCode: 409,
    });
    expectNothingCreated();
  });

  it('rejects a participant from another restaurant', async () => {
    seedTables(
      participantRow({ restaurant_id: OTHER_RESTAURANT_ID }),
      billSplitRow({ restaurant_id: OTHER_RESTAURANT_ID })
    );

    await expect(checkout()).rejects.toMatchObject({ statusCode: 404 });
    expectNothingCreated();
  });

  it('rejects when the parent bill split belongs to another restaurant', async () => {
    seedTables(participantRow(), billSplitRow({ restaurant_id: OTHER_RESTAURANT_ID }));

    await expect(checkout()).rejects.toMatchObject({ statusCode: 404 });
    expectNothingCreated();
  });

  it('rejects a participant whose parent bill split is missing', async () => {
    seedTables(participantRow(), null);

    await expect(checkout()).rejects.toMatchObject({
      message: 'Bill split not found.',
      statusCode: 404,
    });
    expectNothingCreated();
  });

  it('rejects a participant of a cancelled bill split', async () => {
    seedTables(participantRow(), billSplitRow({ status: 'CANCELLED' }));

    await expect(checkout()).rejects.toMatchObject({
      message: 'This bill split has been cancelled.',
      statusCode: 409,
    });
    expectNothingCreated();
  });

  it('creates the Razorpay order and payment for a matching participant', async () => {
    seedTables(participantRow(), billSplitRow());

    const result = await checkout();

    expect(result).toMatchObject({
      razorpayOrderId: 'order_rzp_test_1',
      amountPaise: 4000,
    });
    expect(hoisted.razorpayCreate).toHaveBeenCalledTimes(1);
    expect(hoisted.razorpayCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 4000,
        notes: expect.objectContaining({
          orderId: ORDER_ID,
          splitParticipantId: PARTICIPANT_ID,
        }),
      })
    );
    const paymentInserts = hoisted.inserts.filter((i) => i.table === 'payments');
    expect(paymentInserts).toHaveLength(1);
    expect(paymentInserts[0].row).toMatchObject({
      restaurant_id: RESTAURANT_ID,
      order_id: ORDER_ID,
      split_participant_id: PARTICIPANT_ID,
      amount_paise: 4000,
      status: 'PENDING',
    });
  });
});
