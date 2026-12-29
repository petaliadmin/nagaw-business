import { LABOUR_LINE, type OrderDto } from '@nagaw/shared';
import { describe, expect, it } from 'vitest';
import {
  eventWords,
  installmentDays,
  longDate,
  repairLinesOf,
  repairLinesToSend,
  repairMessage,
  toggleFault,
} from './telephony';

const prices = { faultPrices: { screen: 25_000 }, labour: 5000 };

describe('the phone touched', () => {
  it('adds the part and the labour once, and takes them away', () => {
    const one = toggleFault([], 'screen', prices);
    expect(one.map((l) => [l.label, l.price])).toEqual([
      ['Écran neuf', '25000'],
      [LABOUR_LINE, '5000'],
    ]);
    const two = toggleFault(one, 'battery', prices);
    // No usual price: it is typed, never invented.
    expect(two.map((l) => [l.label, l.price])).toEqual([
      ['Écran neuf', '25000'],
      ['Batterie neuve', ''],
      [LABOUR_LINE, '5000'],
    ]);
    const left = toggleFault(toggleFault(two, 'screen', prices), 'battery', {
      ...prices,
    });
    expect(left).toEqual([]);
  });

  it('comes back from an order as it was touched', () => {
    const line = {
      productId: 'p1',
      label: 'Écran 64 Go',
      unit: 'piece' as const,
      quantity: 1,
      unitPrice: 25_000,
      lineTotal: 25_000,
      note: 'Écran neuf',
    };
    const [back] = repairLinesOf([line]);
    expect(back).toMatchObject({ fault: 'screen', productId: 'p1' });
    expect(repairLinesToSend([back!])).toEqual([
      {
        productId: 'p1',
        label: 'Écran neuf',
        note: 'Écran neuf',
        price: '25000',
      },
    ]);
    // Free under the guarantee: its worth is not lost.
    expect(repairLinesOf([{ ...line, lineTotal: 0 }])[0]!.price).toBe('25000');
    expect(repairLinesOf([{ ...line, priceToSet: true }])).toEqual([]);
  });
});

describe('words', () => {
  it('says days and history as one reads them', () => {
    expect(longDate('2027-06-22')).toBe('22 juin 2027');
    expect(
      installmentDays([
        { dueOn: '2027-01-22', amount: 1 },
        { dueOn: '2027-02-22', amount: 1 },
      ]),
    ).toBe('22 janvier et 22 février');
    expect(eventWords({ kind: 'check', on: '', label: '', points: 12 })).toBe(
      'Contrôlé, 12 points',
    );
  });

  it('asks for a yes, then says it is ready', () => {
    const order = {
      customer: { id: '1', name: 'Cheikh Mbaye', phone: '' },
      lines: [{}],
      total: 30_000,
      remaining: 20_000,
      repair: { device: 'Téléphone noir', step: 'diagnosis', accepted: null },
    } as unknown as OrderDto;
    const say = (o: OrderDto) =>
      repairMessage(o, 'Touba Mobile', (v) => `${v} F`, 'https://x/r/1');
    expect(say(order)).toContain('coûte 30000 F');
    expect(say(order)).toContain('acceptez-le ici : https://x/r/1');
    const ready = {
      ...order,
      repair: { ...order.repair!, step: 'ready' as const },
    };
    expect(say(ready)).toContain('est réparé');
    expect(say(ready)).toContain('Reste à payer : 20000 F.');
  });
});
