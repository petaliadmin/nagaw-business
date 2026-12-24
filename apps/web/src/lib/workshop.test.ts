import type { OrderDto } from '@nagaw/shared';
import { describe, expect, it } from 'vitest';
import {
  dayWord,
  fabricWords,
  fittingWords,
  hourWords,
  lateWords,
  outfitWords,
  workshopMessage,
} from './workshop';

const today = '2026-12-22'; // a Tuesday

const order = {
  customer: { id: 'c', name: 'Mme Sarr', phone: '' },
  requester: null,
  lines: [
    {
      productId: null,
      label: 'Grand boubou',
      unit: 'piece',
      quantity: 1,
      unitPrice: 45_000,
      lineTotal: 45_000,
      note: '',
      fabric: { name: 'Bazin', color: 'blue', meters: 5.5, fromCustomer: true },
    },
  ],
  step: 'sewing',
  fitting: { on: '2026-12-24', time: '16:00' },
  late: false,
  dueOn: '2026-12-26',
  remaining: 25_000,
} as unknown as OrderDto;

describe('words of the workshop', () => {
  it('names the near days, then writes the date', () => {
    expect(dayWord('2026-12-22', today)).toBe('Aujourd’hui');
    expect(dayWord('2026-12-23', today)).toBe('Demain');
    expect(dayWord('2026-12-21', today)).toBe('Hier');
    expect(dayWord('2026-12-24', today)).toBe('Jeudi');
    expect(dayWord('2026-12-29', today)).toBe('29 déc.');
    expect(dayWord('2026-12-10', today)).toBe('10 déc.');
    expect(lateWords('2026-12-21', today)).toBe('1 jour');
    expect(lateWords('2026-12-19', today)).toBe('3 jours');
  });

  it('writes hours as people say them', () => {
    expect(hourWords('16:00')).toBe('16 h');
    expect(hourWords('09:30')).toBe('9 h 30');
    expect(fittingWords({ on: '2026-12-24', time: '16:00' }, today)).toBe(
      'jeudi à 16 h',
    );
    expect(fittingWords({ on: '2027-01-04', time: null }, today)).toBe(
      'le 4 janv.',
    );
  });

  it('names an outfit and its fabric', () => {
    expect(outfitWords(order)).toBe('Grand boubou, Bazin bleu');
    expect(outfitWords({ lines: [order.lines[0]!, order.lines[0]!] })).toBe(
      'Grand boubou, Bazin bleu et 1 autre',
    );
    expect(fabricWords(order.lines[0]!, true)).toBe(
      'Bazin bleu, 5,5 m, fourni par le client',
    );
  });

  it('tells the customer what matters now', () => {
    const money = (value: number) => `${value} F CFA`;
    const say = (change: Partial<OrderDto>) =>
      workshopMessage({ ...order, ...change }, 'Atelier Fatou', money, today);
    expect(say({})).toContain('est prévu jeudi à 16 h');
    expect(say({ step: 'ready' })).toContain('est prête');
    expect(say({ fitting: null, late: true })).toContain('plus de temps');
    expect(say({ remaining: 0 })).toContain('Tout est payé');
    expect(say({})).toContain('25000 F CFA');
    expect(say({})).not.toContain('Suivez');
    expect(
      workshopMessage(
        order,
        'Atelier Fatou',
        money,
        today,
        'https://x/suivi/1',
      ),
    ).toContain('Suivez votre tenue : https://x/suivi/1');
  });
});
