import {
  toSaleLot,
  type LotDto,
  type ProductDto,
  type RestockDto,
} from '@nagaw/shared';
import { describe, expect, it } from 'vitest';
import { picksOf } from '@/components/trade/pharmacy/lot-advice';
import {
  barWidth,
  boxes,
  bySupplier,
  countdown,
  horizonOf,
  orderMessage,
  returnMessage,
  splitLots,
} from './pharmacy';

const TODAY = '2026-12-22';
const lot = (code: string, expiresOn: string, quantity: number): LotDto => ({
  id: code,
  code,
  expiresOn,
  place: 'B2',
  front: false,
  quantity,
  product: { id: 'p', name: 'Paracétamol', unit: 'piece', salePrice: 1000 },
  supplier: null,
});

describe('the dates', () => {
  it('are said in days, as boxes', () => {
    expect(countdown('2027-01-15', TODAY)).toBe('24 jours');
    expect(countdown(TODAY, TODAY)).toBe('Aujourd’hui');
    expect(countdown('2026-12-21', TODAY)).toBe('Périmé');
    expect(barWidth('2027-03-22', TODAY)).toBe(50);
    expect(barWidth('2030-01-01', TODAY)).toBe(100);
    expect(boxes(1, 'piece')).toBe('1 boîte');
    expect(boxes(36, 'piece')).toBe('36 boîtes');
    expect(boxes(2, 'kg')).toBe('2 kg');
  });
  it('keep apart what is expired and what can be saved', () => {
    const lots = [
      lot('OLD', '2026-12-01', 3),
      lot('A214', '2027-03-12', 36),
      lot('A377', '2028-01-31', 40),
    ];
    const { expired, soon, value } = splitLots(lots, TODAY, 90);
    expect(expired.map((l) => l.code)).toEqual(['OLD']);
    expect(soon.map((l) => l.code)).toEqual(['A214']);
    expect(value).toBe(36_000);
    expect(horizonOf('30', 90)).toBe(30);
    expect(horizonOf('7', 90)).toBe(90);
  });
  it('are written to a supplier', () => {
    expect(returnMessage(lot('S051', '2027-01-15', 10), 'Marché')).toContain(
      'lot S051, 10 boîtes, périme le 15 janvier 2027',
    );
  });
});

describe('what to order', () => {
  const item = (name: string, supplier: string | null): RestockDto => ({
    productId: name,
    name,
    unit: 'piece',
    stockQuantity: 1,
    threshold: 5,
    supplier: supplier ? { id: supplier, name: supplier, phone: '77' } : null,
  });
  it('is grouped by supplier, those of nobody last', () => {
    const groups = bySupplier([
      item('A', null),
      item('B', 'Laborex'),
      item('C', 'Laborex'),
    ]);
    expect(groups.map((g) => g.items.map((i) => i.name))).toEqual([
      ['B', 'C'],
      ['A'],
    ]);
    expect(orderMessage([item('B', null)], 'Marché')).toContain(
      '- B (reste 1 boîte)',
    );
  });
});

describe('the lots to take at the checkout', () => {
  const all = [
    lot('A214', '2027-03-12', 36),
    lot('A377', '2028-01-31', 40),
    lot('OLD', '2026-12-01', 3),
  ].map(toSaleLot);
  const pick = (stockQuantity: number, quantity: number) =>
    picksOf(
      all,
      [
        {
          product: {
            id: 'p',
            name: 'Paracétamol',
            unit: 'piece',
            stockQuantity,
          } as ProductDto,
          quantity,
        },
      ],
      TODAY,
    )[0]?.lots.map((l) => `${l.code}:${l.taken}${l.urgent ? '!' : ''}`);
  it('start with the first to expire, never an expired one', () => {
    expect(pick(79, 2)).toEqual(['A214:2!']);
    expect(pick(79, 40)).toEqual(['A214:36!', 'A377:4']);
    // Ten were sold on this phone since the copy.
    expect(pick(69, 30)).toEqual(['A214:26!', 'A377:4']);
  });
});
