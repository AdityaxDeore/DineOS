import { describe, expect, it } from 'vitest';
import { sortKitchenTickets } from '@/services/orders/logic';

const ticket = (id: string, orderNumber: number, createdAt: string, isOverdue = false) => ({
  id,
  orderNumber,
  createdAt,
  isOverdue,
});

// Deliberately shuffled, with a same-timestamp pair for tie-breaking.
const tickets = [
  ticket('c', 103, '2026-12-18T10:10:00.000Z'),
  ticket('a', 101, '2026-12-18T10:00:00.000Z'),
  ticket('d', 104, '2026-12-18T10:05:00.000Z', true),
  ticket('b', 102, '2026-12-18T10:00:00.000Z'),
];

const ids = (list: typeof tickets) => list.map((t) => t.id);

describe('sortKitchenTickets', () => {
  it('sorts oldest first, breaking ties by order number', () => {
    expect(ids(sortKitchenTickets(tickets, 'oldest'))).toEqual(['a', 'b', 'd', 'c']);
  });

  it('sorts newest first, still breaking ties deterministically', () => {
    expect(ids(sortKitchenTickets(tickets, 'newest'))).toEqual(['c', 'd', 'a', 'b']);
  });

  it('puts overdue tickets first for longest-waiting, then longest waiting', () => {
    expect(ids(sortKitchenTickets(tickets, 'longest-waiting'))).toEqual(['d', 'a', 'b', 'c']);
  });

  it('breaks same-timestamp, same-order-number ties by id', () => {
    const sameSlot = [
      ticket('ticket-c', 101, '2026-12-18T10:00:00.000Z'),
      ticket('ticket-a', 101, '2026-12-18T10:00:00.000Z'),
      ticket('ticket-b', 101, '2026-12-18T10:00:00.000Z'),
    ];
    for (const mode of ['oldest', 'newest', 'longest-waiting'] as const) {
      expect(ids(sortKitchenTickets(sameSlot, mode))).toEqual([
        'ticket-a',
        'ticket-b',
        'ticket-c',
      ]);
      // Input order shouldn't matter — reversed input, same result.
      expect(ids(sortKitchenTickets([...sameSlot].reverse(), mode))).toEqual([
        'ticket-a',
        'ticket-b',
        'ticket-c',
      ]);
    }
  });

  it('does not mutate the input or change ticket status/order data', () => {
    const before = ids(tickets);
    const sorted = sortKitchenTickets(tickets, 'newest');
    expect(ids(tickets)).toEqual(before);
    expect(sorted).not.toBe(tickets);
  });

  it('handles empty and single-ticket lists', () => {
    expect(sortKitchenTickets([], 'oldest')).toEqual([]);
    expect(ids(sortKitchenTickets([tickets[0]], 'longest-waiting'))).toEqual(['c']);
  });

  it('treats an unparseable createdAt as the epoch instead of throwing', () => {
    const broken = ticket('x', 99, 'not-a-date');
    expect(ids(sortKitchenTickets([tickets[0], broken], 'oldest'))).toEqual(['x', 'c']);
  });
});
