import { describe, expect, it } from 'vitest';
import { saleListQuerySchema } from './sales.js';
import {
  isoMonthSchema,
  monthLabel,
  monthPeriod,
  monthReportQuerySchema,
  previousMonth,
} from './stats.js';

describe('a calendar month (ADR-082)', () => {
  it('accepts AAAA-MM only', () => {
    expect(isoMonthSchema.safeParse('2026-12').success).toBe(true);
    for (const bad of ['2026-13', '2026-00', '2026-1', '12-2026', ''])
      expect(isoMonthSchema.safeParse(bad).success).toBe(false);
    expect(monthReportQuerySchema.safeParse({}).success).toBe(false);
  });

  it('knows its first and last day, leap years included', () => {
    expect(monthPeriod('2026-12')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(monthPeriod('2028-02').to).toBe('2028-02-29');
    expect(monthPeriod('2026-02').to).toBe('2026-02-28');
    expect(monthPeriod('2026-04').to).toBe('2026-04-30');
  });

  it('is named in French and has a month before', () => {
    expect(monthLabel('2026-12')).toBe('décembre 2026');
    expect(previousMonth('2026-01')).toBe('2025-12');
    expect(previousMonth('2026-10')).toBe('2026-09');
  });

  it('is one choice among a day, a month or every sale', () => {
    expect(saleListQuerySchema.safeParse({ month: '2026-12' }).success).toBe(
      true,
    );
    expect(
      saleListQuerySchema.safeParse({ month: '2026-12', day: '2026-12-01' })
        .success,
    ).toBe(false);
    expect(
      saleListQuerySchema.safeParse({ month: '2026-12', all: 'true' }).success,
    ).toBe(false);
  });
});
