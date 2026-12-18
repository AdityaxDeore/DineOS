import { describe, expect, it } from 'vitest';
import {
  isValidDateOnly,
  resolveAnalyticsRange,
  startOfDayInTimeZone,
  validateCustomRange,
} from '@/services/analytics/logic';

describe('validateCustomRange', () => {
  it('accepts a normal inclusive range and a single day', () => {
    expect(validateCustomRange('2026-12-01', '2026-12-07')).toBeNull();
    expect(validateCustomRange('2026-12-01', '2026-12-01')).toBeNull();
  });

  it('rejects end before start, missing and malformed dates', () => {
    expect(validateCustomRange('2026-12-07', '2026-12-01')).toMatch(/earlier/);
    expect(validateCustomRange('', '2026-12-01')).toMatch(/both/);
    expect(validateCustomRange('2026-12-01', '')).toMatch(/both/);
    expect(validateCustomRange('01/12/2026', '2026-12-07')).toMatch(/valid/);
    expect(validateCustomRange('2026-02-30', '2026-03-01')).toMatch(/valid/);
  });

  it('rejects ranges longer than a year', () => {
    expect(validateCustomRange('2025-01-01', '2026-12-31')).toMatch(/366/);
    expect(validateCustomRange('2026-01-01', '2026-12-31')).toBeNull();
  });
});

describe('isValidDateOnly', () => {
  it('is strict about format and calendar validity', () => {
    expect(isValidDateOnly('2026-02-29')).toBe(false); // 2026 not a leap year
    expect(isValidDateOnly('2024-02-29')).toBe(true);
    expect(isValidDateOnly('2026-13-01')).toBe(false);
    expect(isValidDateOnly('2026-1-1')).toBe(false);
  });
});

describe('resolveAnalyticsRange custom', () => {
  it('interprets dates in the restaurant timezone, inclusive both ends', () => {
    const result = resolveAnalyticsRange(
      { range: 'custom', from: '2026-12-01', to: '2026-12-07' },
      { timeZone: 'Asia/Kolkata' }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // IST is UTC+5:30, so local midnight 1 Dec = 30 Nov 18:30 UTC.
    expect(result.range.from.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(result.range.to.toISOString()).toBe('2026-12-07T18:29:59.999Z');
    expect(result.range.preset).toBe('custom');
    expect(result.range.label).toContain('2026');
  });

  it('handles a DST timezone boundary', () => {
    // US DST ends 1 Nov 2026; midnight that day in New York is still EDT (UTC-4)
    // at 00:00, so 1 Nov local = 04:00 UTC.
    expect(startOfDayInTimeZone('2026-11-01', 'America/New_York').toISOString()).toBe(
      '2026-11-01T04:00:00.000Z'
    );
    expect(startOfDayInTimeZone('2026-11-02', 'America/New_York').toISOString()).toBe(
      '2026-11-02T05:00:00.000Z'
    );
  });

  it('errors instead of silently falling back', () => {
    expect(resolveAnalyticsRange({ range: 'custom', from: '2026-12-01' }).ok).toBe(false);
    expect(resolveAnalyticsRange({ from: '2026-12-07', to: '2026-12-01' }).ok).toBe(false);
    expect(resolveAnalyticsRange({ from: 'junk', to: '2026-12-01' }).ok).toBe(false);
    expect(resolveAnalyticsRange({ range: 'fortnight' }).ok).toBe(false);
  });

  it('falls back to Asia/Kolkata for an invalid configured timezone', () => {
    const result = resolveAnalyticsRange(
      { from: '2026-12-01', to: '2026-12-01' },
      { timeZone: 'Not/AZone' }
    );
    expect(result.ok && result.range.timeZone).toBe('Asia/Kolkata');
  });
});

describe('resolveAnalyticsRange presets', () => {
  const now = new Date('2026-12-18T10:00:00.000Z');

  it('keeps rolling presets and defaults to 7d', () => {
    const week = resolveAnalyticsRange({}, { now, timeZone: 'Asia/Kolkata' });
    expect(week.ok && week.range.preset).toBe('7d');
    expect(week.ok && week.range.from.toISOString()).toBe('2026-12-11T10:00:00.000Z');
    expect(week.ok && week.range.to).toEqual(now);
  });

  it('today starts at restaurant-local midnight', () => {
    // 10:00 UTC = 15:30 IST on 18 Dec, so today starts 17 Dec 18:30 UTC.
    const today = resolveAnalyticsRange({ range: 'today' }, { now, timeZone: 'Asia/Kolkata' });
    expect(today.ok && today.range.from.toISOString()).toBe('2026-12-17T18:30:00.000Z');
  });
});
