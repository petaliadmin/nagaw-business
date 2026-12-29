import { describe, expect, it } from 'vitest';
import {
  addMonths,
  formatImei,
  imeiSchema,
  installmentPlan,
  isPriced,
  isValidImei,
  repairInputSchema,
  repairStepOf,
  sellHandsetSchema,
  warrantyLeft,
} from './telephony.js';

describe('IMEI', () => {
  it('checks the last digit', () => {
    expect(isValidImei('490154203237518')).toBe(true);
    expect(isValidImei('490154203237519')).toBe(false);
    expect(isValidImei('000000000000000')).toBe(false);
  });
  it('reads what is on the box, and refuses a short number', () => {
    expect(imeiSchema.parse('IMEI 1: 49 015420 323751 8')).toBe(
      '490154203237518',
    );
    expect(imeiSchema.parse('49-015420-323751-8')).toBe('490154203237518');
    expect(imeiSchema.safeParse('4901').error?.issues).toHaveLength(1);
    expect(formatImei('490154203237518')).toBe('49 015420 323751 8');
  });
});

describe('payments in several times', () => {
  it('keeps the odd francs for the first day, as on the mock-up', () => {
    expect(installmentPlan(95_000, 3, '2026-12-22')).toEqual({
      first: 35_000,
      later: [
        { dueOn: '2027-01-22', amount: 30_000 },
        { dueOn: '2027-02-22', amount: 30_000 },
      ],
    });
    expect(installmentPlan(95_000, 1, '2026-12-22')).toEqual({
      first: 95_000,
      later: [],
    });
  });
  it('always adds up to the price', () => {
    for (const total of [7, 999, 12_345, 95_000, 1_234_567])
      for (const times of [2, 3, 5, 12]) {
        const { first, later } = installmentPlan(total, times, '2026-01-31');
        expect(first + later.reduce((sum, l) => sum + l.amount, 0)).toBe(total);
        expect(first).toBeGreaterThan(0);
      }
  });
  it('needs a customer to owe', () => {
    const sale = {
      clientOperationId: crypto.randomUUID(),
      price: 95_000,
      warrantyMonths: 6,
      times: 3,
      method: 'cash',
      expectedFirst: 35_000,
    };
    expect(sellHandsetSchema.safeParse(sale).success).toBe(false);
    expect(sellHandsetSchema.safeParse({ ...sale, times: 1 }).success).toBe(
      true,
    );
  });
});

describe('guarantee', () => {
  it('ends on the same day, or on the last of a shorter month', () => {
    expect(addMonths('2026-12-22', 6)).toBe('2027-06-22');
    expect(addMonths('2026-08-31', 6)).toBe('2027-02-28');
    expect(addMonths('2027-11-30', 3)).toBe('2028-02-29');
  });
  it('says what is left', () => {
    const sale = { soldOn: '2026-12-22', warrantyUntil: '2027-06-22' };
    expect(warrantyLeft(sale, '2026-12-22')).toEqual({
      days: 182,
      percent: 100,
    });
    expect(warrantyLeft(sale, '2027-01-21')).toEqual({
      days: 152,
      percent: 84,
    });
    expect(warrantyLeft(sale, '2028-01-01')).toEqual({ days: 0, percent: 0 });
  });
});

describe('repairs', () => {
  it('knows the step from the order', () => {
    expect(repairStepOf('received', 'repair')).toBe('received');
    expect(repairStepOf('in_preparation', null)).toBe('diagnosis');
    expect(repairStepOf('in_preparation', 'repair')).toBe('repair');
    expect(repairStepOf('ready', null)).toBe('ready');
    expect(repairStepOf('delivered', null)).toBeNull();
  });
  it('refuses the code of the phone in the notes', () => {
    const repair = { device: 'Téléphone 64 Go', problem: '' };
    expect(repairInputSchema.safeParse(repair).success).toBe(true);
    expect(
      repairInputSchema.safeParse({ ...repair, problem: 'code : 4521' })
        .success,
    ).toBe(false);
    expect(
      repairInputSchema.safeParse({
        ...repair,
        problem: 'Écran cassé, le code ne passe plus',
      }).success,
    ).toBe(true);
  });
  it('waits for its price', () => {
    expect(isPriced({ lines: [{ priceToSet: true }] })).toBe(false);
    expect(isPriced({ lines: [{}] })).toBe(true);
  });
});
