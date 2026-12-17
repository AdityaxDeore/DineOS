import { describe, expect, it } from 'vitest';
import { KITCHEN_ACTIVE_STATUSES, KITCHEN_HISTORY_STATUSES } from '@/services/orders/logic';

describe('KDS active/history status views', () => {
  it('keeps READY orders in the active view only, not history', () => {
    expect(KITCHEN_ACTIVE_STATUSES).toContain('READY');
    expect(KITCHEN_HISTORY_STATUSES).not.toContain('READY');
  });

  it('has no status shared between the active and history views', () => {
    const overlap = KITCHEN_ACTIVE_STATUSES.filter((status) =>
      KITCHEN_HISTORY_STATUSES.includes(status)
    );
    expect(overlap).toEqual([]);
  });

  it('puts served, completed and cancelled orders in history', () => {
    expect(KITCHEN_HISTORY_STATUSES).toEqual(['SERVED', 'COMPLETED', 'CANCELLED']);
  });
});
