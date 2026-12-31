import { describe, expect, it } from 'vitest';
import {
  daysUntil,
  insuranceShare,
  lotsAfter,
  lotToTake,
  parseExpiry,
  placeLabel,
  placesOf,
  receiveLotSchema,
  servePrescriptionSchema,
  urgencyOf,
} from './index.js';

const lot = (id: string, expiresOn: string, quantity: number) => ({
  id,
  expiresOn,
  quantity,
});
const held = (state: ReturnType<typeof lotsAfter>) => [
  ...state.lots.map((l) => l.quantity),
  state.loose,
];

describe('the date printed on a box', () => {
  it('is read as it is written', () => {
    expect(parseExpiry('03/2027')).toBe('2027-03-31');
    expect(parseExpiry('02-28')).toBe('2028-02-29');
    expect(parseExpiry(' 12.03.2027 ')).toBe('2027-03-12');
    expect(parseExpiry('3 2027')).toBe('2027-03-31');
    for (const wrong of ['', '2027', '13/2027', '31/02/2027', 'mars 2027'])
      expect(parseExpiry(wrong), wrong).toBeNull();
  });
  it('counts down', () => {
    expect(daysUntil('2027-03-12', '2026-12-22')).toBe(80);
    expect(urgencyOf('2026-12-21', '2026-12-22')).toBe('expired');
    expect(urgencyOf('2026-12-22', '2026-12-22')).toBe('now');
    expect(urgencyOf('2027-01-21', '2026-12-22')).toBe('now');
    expect(urgencyOf('2027-03-12', '2026-12-22')).toBe('soon');
    expect(urgencyOf('2027-03-12', '2026-12-22', 30)).toBe('ok');
  });
});

describe('what is left of each lot', () => {
  const state = {
    lots: [lot('b', '2028-01-31', 40), lot('a', '2027-03-12', 36)],
    loose: 5,
  };
  it('sells first what expires first, then what has no lot', () => {
    expect(
      held(lotsAfter(state, [{ day: '2026-12-22', in: 0, out: 6 }], 75)),
    ).toEqual([30, 40, 5]);
    expect(
      held(lotsAfter(state, [{ day: '2026-12-22', in: 0, out: 78 }], 3)),
    ).toEqual([0, 0, 3]);
  });
  it('never sells an expired lot before the others', () => {
    const days = [
      // The last day it can be sold, then the day after.
      { day: '2027-03-12', in: 0, out: 10 },
      { day: '2027-03-13', in: 0, out: 10 },
    ];
    expect(held(lotsAfter(state, days, 61))).toEqual([26, 30, 5]);
    expect(
      held(lotsAfter(state, [{ day: '2027-04-01', in: 0, out: 50 }], 31)),
    ).toEqual([31, 0, 0]);
  });
  it('keeps apart what came in without a lot', () => {
    expect(
      held(lotsAfter(state, [{ day: '2026-12-22', in: 20, out: 6 }], 95)),
    ).toEqual([30, 40, 25]);
    // Given back more than sold that day.
    expect(
      held(lotsAfter(state, [{ day: '2026-12-22', in: 0, out: -2 }], 83)),
    ).toEqual([36, 40, 7]);
  });
  it('always follows the recorded stock', () => {
    expect(held(lotsAfter(state, [], 70))).toEqual([25, 40, 5]);
    expect(held(lotsAfter(state, [], 90))).toEqual([36, 40, 14]);
    expect(held(lotsAfter(state, [], -3))).toEqual([0, 0, 0]);
  });
  it('says which lot to take', () => {
    expect(lotToTake(state.lots, '2026-12-22')?.id).toBe('a');
    expect(lotToTake(state.lots, '2027-03-13')?.id).toBe('b');
    expect(lotToTake([], '2026-12-22')).toBeNull();
  });
});

describe('the counter', () => {
  it('shares to the franc', () => {
    expect(insuranceShare(18_000, 80)).toEqual({
      insurance: 14_400,
      patient: 3_600,
    });
    expect(insuranceShare(1_005, 50)).toEqual({ insurance: 503, patient: 502 });
    expect(insuranceShare(1_005, 0).patient).toBe(1_005);
  });
  it('names the places', () => {
    expect(placesOf(2, 2)).toEqual([
      ['A1', 'A2'],
      ['B1', 'B2'],
    ]);
    expect(placeLabel('B2')).toBe('Étagère B2');
    expect(placeLabel('R')).toBe('Réserve');
    expect(placeLabel(null)).toBe('Non rangé');
  });
  it('refuses what makes no sense', () => {
    const received = {
      clientOperationId: crypto.randomUUID(),
      code: ' a214 ',
      expiresOn: '2027-03-12',
      quantity: 12,
      place: 'b2',
    };
    expect(receiveLotSchema.parse(received)).toMatchObject({
      code: 'A214',
      place: 'B2',
      fromStock: false,
    });
    expect(
      receiveLotSchema.safeParse({ ...received, expiresOn: '2027-02-30' })
        .success,
    ).toBe(false);
    expect(
      receiveLotSchema.safeParse({ ...received, place: 'Z9' }).success,
    ).toBe(false);
    expect(
      servePrescriptionSchema.safeParse({
        clientOperationId: crypto.randomUUID(),
        expectedTotal: 1,
        payment: { method: 'credit' },
      }).success,
    ).toBe(false);
  });
});
