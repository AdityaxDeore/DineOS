import { describe, expect, it } from 'vitest';
import { validateSplitParticipantForOrder } from '@/services/payments/logic';

const order = { id: 'order-b', restaurantId: 'rest-1' };
const participant = { restaurantId: 'rest-1', billSplitId: 'split-b' };
const billSplit = {
  id: 'split-b',
  restaurantId: 'rest-1',
  orderId: 'order-b',
  status: 'OPEN' as const,
};

describe('validateSplitParticipantForOrder', () => {
  it('accepts a participant whose bill split belongs to the checkout order', () => {
    expect(validateSplitParticipantForOrder(participant, billSplit, order)).toEqual({ ok: true });
    expect(
      validateSplitParticipantForOrder(
        participant,
        { ...billSplit, status: 'PARTIALLY_PAID' },
        order
      )
    ).toEqual({ ok: true });
  });

  it('rejects a participant from a different order in the same restaurant', () => {
    expect(
      validateSplitParticipantForOrder(
        { restaurantId: 'rest-1', billSplitId: 'split-a' },
        { id: 'split-a', restaurantId: 'rest-1', orderId: 'order-a', status: 'OPEN' },
        order
      )
    ).toEqual({ ok: false, reason: 'order-mismatch' });
  });

  it('rejects cross-restaurant participants and bill splits', () => {
    expect(
      validateSplitParticipantForOrder(
        { restaurantId: 'rest-2', billSplitId: 'split-b' },
        billSplit,
        order
      )
    ).toEqual({ ok: false, reason: 'restaurant-mismatch' });
    expect(
      validateSplitParticipantForOrder(
        participant,
        { ...billSplit, restaurantId: 'rest-2' },
        order
      )
    ).toEqual({ ok: false, reason: 'restaurant-mismatch' });
  });

  it('rejects a missing parent bill split or one that is not the participant parent', () => {
    expect(validateSplitParticipantForOrder(participant, null, order)).toEqual({
      ok: false,
      reason: 'missing-bill-split',
    });
    expect(
      validateSplitParticipantForOrder(participant, { ...billSplit, id: 'split-other' }, order)
    ).toEqual({ ok: false, reason: 'missing-bill-split' });
  });

  it('rejects participants of a cancelled bill split', () => {
    expect(
      validateSplitParticipantForOrder(participant, { ...billSplit, status: 'CANCELLED' }, order)
    ).toEqual({ ok: false, reason: 'cancelled-bill-split' });
  });

  it('rejects blank identifiers instead of treating them as a match', () => {
    expect(
      validateSplitParticipantForOrder(
        { restaurantId: '', billSplitId: '' },
        { id: '', restaurantId: '', orderId: '', status: 'OPEN' },
        { id: '', restaurantId: '' }
      )
    ).toEqual({ ok: false, reason: 'missing-bill-split' });
  });
});
