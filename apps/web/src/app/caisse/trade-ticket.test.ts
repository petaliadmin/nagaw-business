import type { SaleDto, SaleLineDto } from '@nagaw/shared';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/font/local', () => ({ default: () => ({ variable: '' }) }));

const { lineWords, paidSentence } = await import('./trade-ticket');
const money = (value: number) => `${value} F`;

const paid = (
  payments: Partial<SaleDto['payments'][number]>[],
  changeGiven: number | null = null,
) =>
  paidSentence(
    { payments, changeGiven, customer: null } as unknown as SaleDto,
    money,
  );

describe('how a sale was paid, in one sentence', () => {
  it('says the change of a cash payment', () => {
    expect(paid([{ method: 'cash', amount: 8600 }], 1400)).toBe(
      'Payé en espèces, 1400 F rendus.',
    );
    expect(paid([{ method: 'cash', amount: 8600 }], 0)).toBe(
      'Payé en espèces.',
    );
  });

  it('never says « payé » for a credit', () => {
    expect(paid([{ method: 'credit', amount: 500 }])).toBe(
      'À crédit : 500 F à recevoir.',
    );
  });

  it('names the operator, and tells a split payment', () => {
    expect(
      paid([{ method: 'mobile_money', provider: 'wave', amount: 500 }]),
    ).toBe('Payé avec Wave.');
    expect(paid([{ method: 'cash' }, { method: 'card' }])).toBe(
      'Payé avec plusieurs moyens.',
    );
  });
});

describe('a line of the ticket', () => {
  const line = {
    label: 'Riz 5 kg',
    unit: 'sac',
    unitLabel: null,
    productUnitId: null,
    priceBasis: 'unit',
    quantity: 2,
    unitPrice: 3000,
    lineTotal: 6000,
    listTotal: 6000,
  } as unknown as SaleLineDto;

  it('counts pieces, with the price of one when there are several', () => {
    expect(lineWords(line, money)).toEqual({
      title: '2 × Riz 5 kg',
      detail: '3000 F le sac',
    });
    expect(lineWords({ ...line, quantity: 1 }, money).detail).toBeNull();
  });

  it('keeps the words of the paper for what is weighed or negotiated', () => {
    expect(lineWords({ ...line, unit: 'kg' }, money).title).toBe('Riz 5 kg');
    expect(lineWords({ ...line, lineTotal: 5500 }, money).title).toBe(
      'Riz 5 kg',
    );
  });
});
