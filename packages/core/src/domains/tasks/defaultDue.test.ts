import { describe, expect, it } from 'vitest';
import { DEFAULT_DUE_DAYS, defaultDueAt, isDefaultDueDays } from './defaultDue.js';

const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

describe('defaultDueAt', () => {
  it('is the next day at 09:00 local by default', () => {
    expect(DEFAULT_DUE_DAYS).toBe(1);
    expect(defaultDueAt(1, local(2026, 12, 3, 15, 40))).toBe(local(2026, 12, 4, 9).toISOString());
  });

  it('0 is the same day, N is N days later, both at 09:00', () => {
    expect(defaultDueAt(0, local(2026, 12, 3, 23, 59))).toBe(local(2026, 12, 3, 9).toISOString());
    expect(defaultDueAt(7, local(2026, 12, 3, 0, 5))).toBe(local(2026, 12, 10, 9).toISOString());
  });

  it('rolls over months and years', () => {
    expect(defaultDueAt(1, local(2026, 1, 31, 12))).toBe(local(2026, 2, 1, 9).toISOString());
    expect(defaultDueAt(1, local(2026, 12, 31, 12))).toBe(local(2027, 1, 1, 9).toISOString());
  });

  it('null means no due date', () => {
    expect(defaultDueAt(null, local(2026, 12, 3))).toBeNull();
  });
});

describe('isDefaultDueDays', () => {
  it('accepts null and whole days 0–365', () => {
    for (const v of [null, 0, 1, 365]) expect(isDefaultDueDays(v)).toBe(true);
    for (const v of [-1, 366, 1.5, '1', undefined, NaN]) expect(isDefaultDueDays(v)).toBe(false);
  });
});
