import { describe, expect, it } from 'vitest';
import {
  commissionOf,
  freeSlots,
  loyaltyCard,
  minutesOf,
  overlaps,
  salonStepOf,
  timeOf,
  usualWeeksOf,
} from './salon.js';

const at = (start: string, minutes: number) => ({
  start: minutesOf(start),
  minutes,
});

describe('salon (ADR-089)', () => {
  it('reads and writes hours', () => {
    expect(minutesOf('09:30')).toBe(570);
    expect(timeOf(570)).toBe('09:30');
  });

  it('sees two appointments at once, not one after the other', () => {
    expect(overlaps(at('11:00', 180), at('13:00', 60))).toBe(true);
    expect(overlaps(at('11:00', 60), at('12:00', 60))).toBe(false);
    expect(overlaps(at('11:00', 180), at('12:00', 30))).toBe(true);
  });

  it('finds the free time of the day', () => {
    const day = [minutesOf('09:00'), minutesOf('16:00')] as const;
    expect(freeSlots([], ...day)).toEqual([at('09:00', 420)]);
    expect(
      freeSlots([at('11:00', 180), at('09:00', 90), at('14:10', 30)], ...day),
    ).toEqual([at('10:30', 30), at('14:40', 80)]);
    // One that ends after closing, one that starts before opening.
    expect(freeSlots([at('08:00', 90), at('15:00', 120)], ...day)).toEqual([
      at('09:30', 330),
    ]);
    // Two at once (forced by an older phone): nothing free inside.
    expect(freeSlots([at('09:00', 300), at('10:00', 30)], ...day)).toEqual([
      at('14:00', 120),
    ]);
  });

  it('gives each her share', () => {
    expect(commissionOf(20_000, 3000)).toBe(6000);
    expect(commissionOf(20_000, 0)).toBe(0);
    expect(commissionOf(333, 5000)).toBe(167);
  });

  it('fills the card, then starts another', () => {
    expect(loyaltyCard(0, 10)).toEqual({ stars: 0, rewarded: false, left: 10 });
    expect(loyaltyCard(7, 10)).toEqual({ stars: 7, rewarded: false, left: 3 });
    expect(loyaltyCard(10, 10)).toEqual({ stars: 10, rewarded: true, left: 0 });
    expect(loyaltyCard(11, 10)).toEqual({ stars: 1, rewarded: false, left: 9 });
  });

  it('learns a habit after three visits', () => {
    expect(usualWeeksOf(2, '2026-01-01', '2026-02-05')).toBeNull();
    expect(usualWeeksOf(3, '2026-01-01', '2026-03-12')).toBe(5);
  });

  it('reads the step from the order', () => {
    const step = (status: string, arrivedAt: string | null = null) =>
      salonStepOf({ status, arrivedAt });
    expect(step('received')).toBe('planned');
    expect(step('received', '2026-12-24')).toBe('arrived');
    expect(step('in_preparation')).toBe('serving');
    expect(step('delivered')).toBe('paid');
    expect(step('cancelled')).toBeNull();
  });
});
