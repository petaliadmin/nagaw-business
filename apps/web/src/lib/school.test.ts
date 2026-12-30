import type { FamilySummaryDto, FeeDto, PupilDto } from '@nagaw/shared';
import { describe, expect, it } from 'vitest';
import {
  absenceMessage,
  askedOf,
  familyView,
  findFamilies,
  halfOf,
  inView,
  monthsPaid,
  nextPayday,
  reminderMessage,
  sayNames,
  shortDay,
} from './school';

const family: FamilySummaryDto = {
  customerId: 'n',
  name: 'Famille Ndiaye',
  parent: { name: 'Mariama Sow', phone: '77 123 45 67' },
  children: [
    { firstName: 'Fatou', className: 'CM1' },
    { firstName: 'Awa', className: 'CP' },
  ],
  late: 30_000,
  due: 45_000,
  state: 'late',
  promise: null,
  remindedOn: null,
};
const money = (amount: number) => `${amount} F`;

describe('the families', () => {
  it('are found by a child, a parent or a number', () => {
    for (const q of ['fatou', 'NDIAYE', 'sow mariama', '7712345', ''])
      expect(findFamilies([family], q)).toHaveLength(1);
    expect(findFamilies([family], 'fatou fall')).toEqual([]);
  });
  it('are sorted by what they owe', () => {
    expect(familyView('x')).toBe('toutes');
    expect(inView(family, 'retard')).toBe(true);
    const planned = { ...family, state: 'planned' as const };
    expect(inView(planned, 'retard')).toBe(false);
    expect(inView(planned, 'encaisser')).toBe(true);
    expect(inView({ ...family, due: 0 }, 'jour')).toBe(true);
  });
  it('are written to kindly and exactly', () => {
    expect(reminderMessage(family, 'École Les Manguiers', money)).toBe(
      'Bonjour Mariama Sow, il reste 30000 F à payer pour la scolarité de Fatou et Awa. Vous pouvez régler à l’école, en espèces ou par Mobile Money. Merci. École Les Manguiers',
    );
    expect(
      absenceMessage(
        {
          firstName: 'Awa',
          parent: { id: 'n', name: 'Mariama Sow', phone: '' },
          class: { id: 'c', name: 'CP' },
        },
        'Les Manguiers',
      ),
    ).toContain('Awa (CP) n’est pas en classe');
    expect(sayNames(['Fatou', 'Ibrahima', 'Awa'])).toBe(
      'Fatou, Ibrahima et Awa',
    );
  });
});

describe('what is asked', () => {
  const fee = (month: string, state: FeeDto['state'], remaining = 15_000) => ({
    month,
    amount: 15_000,
    paid: 15_000 - remaining,
    remaining,
    state,
  });
  const pupil = (fees: FeeDto[]) => ({ fees }) as unknown as PupilDto;
  it('is what is due, else the next month', () => {
    const late = pupil([fee('2026-12', 'late'), fee('2027-01', 'coming')]);
    expect(askedOf([late], null)).toEqual({ amount: 15_000, month: null });
    expect(askedOf([late], '2027-01').amount).toBe(30_000);
    const ok = pupil([fee('2026-12', 'paid', 0), fee('2027-01', 'coming')]);
    expect(askedOf([ok], null)).toEqual({ amount: 15_000, month: '2027-01' });
    expect(askedOf([pupil([])], null).amount).toBe(0);
  });
  it('is halved in round notes, until the next day to pay', () => {
    expect(halfOf(45_000)).toBe(25_000);
    expect(halfOf(12_500)).toBe(6_500);
    const settings = { startMonth: 10, months: 9, dueDay: 5 };
    expect(nextPayday('2026-12-29', settings)).toBe('2027-01-05');
    expect(nextPayday('2026-11-02', settings)).toBe('2026-12-05');
    expect(shortDay('2027-01-05')).toBe('5 janvier');
    expect(shortDay('2027-02-01')).toBe('1er février');
    expect(
      monthsPaid([
        { enrollmentId: 'a', month: null, amount: 1, price: 1, settled: true },
        {
          enrollmentId: 'a',
          month: '2026-12',
          amount: 1,
          price: 1,
          settled: true,
        },
      ]),
    ).toBe('inscription et décembre');
  });
});
