import { describe, expect, it } from 'vitest';
import {
  dueOf,
  enrollSchema,
  familyName,
  familyStateOf,
  feesOf,
  firstPart,
  lateOf,
  ofMonth,
  remainingOf,
  SCHOOL_DEFAULTS,
  schoolYearLabel,
  schoolYearOf,
  shareFees,
  throughMonth,
  yearMonths,
  yearSquares,
  type FeePayment,
} from './school.js';

const settings = SCHOOL_DEFAULTS;
const pay = (
  month: string | null,
  amount: number,
  more: Partial<FeePayment> = {},
): FeePayment => ({
  month,
  amount,
  price: month === null ? 10_000 : 15_000,
  cancelled: false,
  ...more,
});
const child = {
  monthlyFee: 15_000,
  registrationFee: 10_000,
  firstMonth: '2026-10',
  lastMonth: null,
  since: '2026-09-20',
};
const fees = (
  payments: FeePayment[],
  today = '2026-12-29',
  more: Partial<typeof child> = {},
) => feesOf({ ...child, ...more }, payments, 2026, settings, today);

describe('the school year', () => {
  it('runs over two years, and gives way to the next one in summer', () => {
    expect(yearMonths(2026, settings)).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
      '2027-03',
      '2027-04',
      '2027-05',
      '2027-06',
    ]);
    expect(schoolYearOf('2026-12-29', settings)).toBe(2026);
    expect(schoolYearOf('2027-06-30', settings)).toBe(2026);
    expect(schoolYearOf('2027-07-01', settings)).toBe(2027);
    expect(schoolYearLabel(2026, settings)).toBe('2026-2027');
    const calendar = { startMonth: 1, months: 12, dueDay: 5 };
    expect(schoolYearOf('2026-12-29', calendar)).toBe(2026);
    expect(schoolYearLabel(2026, calendar)).toBe('2026');
  });
  it('writes the months as they are said', () => {
    expect(ofMonth('2026-10')).toBe('d’octobre');
    expect(ofMonth('2026-12')).toBe('de décembre');
  });
});

describe('what a child owes', () => {
  it('is late after the day, due in the month, later after', () => {
    const list = fees([pay(null, 10_000), pay('2026-10', 15_000)]);
    expect(list.map((fee) => fee.state)).toEqual([
      'paid',
      'paid',
      'late',
      'late',
      ...Array<string>(6).fill('coming'),
    ]);
    expect(lateOf(list)).toBe(30_000);
    const early = fees([pay(null, 10_000)], '2026-10-05');
    expect(early[1]!.state).toBe('due');
    expect(lateOf(early)).toBe(0);
    expect(dueOf(early)).toBe(15_000);
    expect(fees([], '2026-10-06')[1]!.state).toBe('late');
  });
  it('keeps the price of the day it was paid', () => {
    const dearer = fees([pay('2026-10', 15_000)], undefined, {
      monthlyFee: 20_000,
    });
    expect(dearer[1]).toMatchObject({ state: 'paid', amount: 15_000 });
    expect(dearer[2]).toMatchObject({ remaining: 20_000 });
  });
  it('owes again what a cancelled sale had paid', () => {
    const list = fees([
      pay('2026-10', 5_000, { cancelled: true }),
      pay('2026-10', 10_000),
    ]);
    expect(list[1]).toMatchObject({ paid: 10_000, remaining: 5_000 });
  });
  it('keeps a paid month paid after another cancelled try', () => {
    const list = fees(
      [pay('2026-10', 8_000, { cancelled: true }), pay('2026-10', 15_000)],
      undefined,
      { monthlyFee: 20_000 },
    );
    expect(list[1]).toMatchObject({ state: 'paid', amount: 15_000 });
  });
  it('is not late on the day a child comes', () => {
    const list = fees([], '2026-12-29', { since: '2026-12-29' });
    expect(lateOf(list)).toBe(0);
    expect(lateOf(fees([], '2026-12-30', { since: '2026-12-29' }))).toBe(
      55_000,
    );
  });
  it('stops with the child who leaves, starts with the one who comes', () => {
    const list = feesOf(
      { ...child, firstMonth: '2026-11', lastMonth: '2027-01' },
      [],
      2026,
      settings,
      '2026-12-29',
    );
    expect(list.map((fee) => fee.month)).toEqual([
      null,
      '2026-11',
      '2026-12',
      '2027-01',
    ]);
    expect(fees([], undefined, { registrationFee: 0 })[0]!.month).toBe(
      '2026-10',
    );
  });
});

describe('one payment, several children', () => {
  const two = [
    { enrollmentId: 'fatou', fees: fees([pay(null, 10_000)]) },
    { enrollmentId: 'awa', fees: fees([pay(null, 10_000)]) },
  ];
  it('pays the oldest first, and never loses a franc', () => {
    expect(shareFees(40_000, two)).toEqual([
      {
        enrollmentId: 'fatou',
        month: '2026-10',
        amount: 15_000,
        price: 15_000,
        settled: true,
      },
      {
        enrollmentId: 'awa',
        month: '2026-10',
        amount: 15_000,
        price: 15_000,
        settled: true,
      },
      {
        enrollmentId: 'fatou',
        month: '2026-11',
        amount: 10_000,
        price: 15_000,
        settled: false,
      },
    ]);
    for (const amount of [1, 14_999, 45_001, 270_000])
      expect(shareFees(amount, two)!.reduce((s, p) => s + p.amount, 0)).toBe(
        amount,
      );
    expect(shareFees(270_001, two)).toBeNull();
    expect(remainingOf(two[0]!.fees)).toBe(135_000);
  });
  it('shows a year in squares', () => {
    const squares = yearSquares(yearMonths(2026, settings), two);
    expect(squares).toHaveLength(9);
    expect(squares[0]).toEqual({
      month: '2026-10',
      amount: 30_000,
      remaining: 30_000,
      state: 'late',
    });
    expect(throughMonth('2026-11', two)).toBe(60_000);
  });
  it('splits in round parts', () => {
    expect(firstPart(45_000, 2)).toBe(22_500);
    expect(firstPart(45_000, 2, 5_000)).toBe(25_000);
    expect(firstPart(300, 2)).toBe(300);
  });
});

describe('a family', () => {
  const state = (late: number, promise: number | null, dueOn = '2027-01-05') =>
    familyStateOf({
      late,
      due: late,
      promise: promise === null ? null : { amount: promise, dueOn },
      today: '2026-12-29',
    });
  it('is not late while the day they gave is to come', () => {
    expect(state(20_000, null)).toBe('late');
    expect(state(20_000, 20_000)).toBe('planned');
    expect(state(20_000, 5_000)).toBe('late');
    expect(state(20_000, 20_000, '2026-12-28')).toBe('late');
    expect(state(0, null)).toBe('ok');
  });
  it('has the name of its children', () => {
    expect(familyName('Mariama Sow', [{ lastName: 'Ndiaye' }])).toBe(
      'Famille Ndiaye',
    );
    expect(familyName('Mariama Sow', [])).toBe('Famille Sow');
  });
  it('gives a child a name', () => {
    const id = 'aaaaaaaa-0000-4000-8000-000000000001';
    const base = { clientOperationId: id, classId: id };
    const ok = (more: object) => enrollSchema.safeParse({ ...base, ...more });
    expect(ok({ studentId: id }).success).toBe(true);
    expect(ok({ customerId: id, firstName: 'Awa' }).success).toBe(false);
    expect(ok({ firstName: 'Awa', lastName: 'Fall' }).success).toBe(false);
  });
});
