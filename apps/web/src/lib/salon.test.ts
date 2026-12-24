import type { OrderDto } from '@nagaw/shared';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  appointmentMessage,
  comeBackMessage,
  currentAppointment,
  freeText,
  layDay,
  longDay,
  mondayOf,
  servicesWords,
  slotWords,
} from './salon';

const order = {
  customer: { id: 'c', name: 'Khady Diouf', phone: '' },
  requester: null,
  lines: [
    { label: 'Tresses', service: true },
    { label: 'Soin', service: true },
    { label: 'Huile de coco', service: false },
  ],
  dueOn: '2027-01-26',
  dueTime: '11:00',
  durationMinutes: 180,
  staff: { id: 's', name: 'Awa' },
  paid: 0,
  remaining: 23_000,
} as unknown as OrderDto;

describe('words of a salon', () => {
  it('counts days and weeks', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(mondayOf('2026-12-24')).toBe('2026-12-21');
    expect(mondayOf('2026-12-21')).toBe('2026-12-21');
    // Sunday ends the week.
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(longDay('2027-01-26')).toBe('Mardi 26 janvier');
  });

  it('names the services, not the goods', () => {
    expect(servicesWords(order)).toBe('Tresses et soin');
    expect(slotWords('11:00', 180)).toBe('11 h à 14 h');
    expect(slotWords('09:30', 45)).toBe('9 h 30 à 10 h 15');
  });

  it('writes to the customer', () => {
    const money = (value: number) => `${value} F CFA`;
    const message = appointmentMessage(order, 'Salon Bineta', money);
    expect(message).toContain('mardi 26 janvier à 11 h avec Awa');
    expect(message).toContain('Comptez 3 h.');
    expect(message).not.toContain('Avance');
    expect(
      appointmentMessage(
        { ...order, paid: 5000, remaining: 18_000 },
        'Salon Bineta',
        money,
      ),
    ).toContain('Avance reçue : 5000 F CFA, reste 18000 F CFA');
    expect(
      comeBackMessage('Khady', 'Salon Bineta', {
        on: '2027-01-26',
        time: '11:00',
        staff: 'Awa',
      }),
    ).toContain('je vous propose mardi 26 janvier à 11 h avec Awa');
    expect(comeBackMessage('Khady', 'Salon Bineta', null)).toContain(
      'Quel jour vous arrange',
    );
  });
});

describe('the day of a salon', () => {
  const at = (
    dueTime: string,
    durationMinutes: number | null,
    staffId: string | null,
    salonStep: string | null = 'planned',
  ) =>
    ({
      ...order,
      dueTime,
      durationMinutes,
      staff: staffId ? { id: staffId, name: staffId } : null,
      salonStep,
    }) as unknown as OrderDto;
  const staff = ['awa', 'bineta'].map((id) => ({
    id,
    name: id,
    commissionBasisPoints: null,
    status: 'active' as const,
  }));
  const hours = { opensAt: '09:00', closesAt: '19:00' };

  it('gives a column to each, with what is free', () => {
    const day = layDay(
      [at('09:00', 90, 'awa'), at('11:00', 180, 'awa')],
      staff,
      hours,
      0,
    );
    expect(day.columns.map((column) => column.name)).toEqual(['awa', 'bineta']);
    expect(day.columns[0]!.free).toEqual([
      { start: 630, minutes: 30 },
      { start: 840, minutes: 300 },
    ]);
    expect(day.columns[1]!.free).toEqual([{ start: 540, minutes: 600 }]);
  });

  it('puts side by side those nobody was chosen for', () => {
    const day = layDay(
      [at('10:00', 60, null), at('10:30', 60, null), at('11:00', null, null)],
      staff,
      hours,
      null,
    );
    const nobody = day.columns.at(-1)!;
    expect(nobody.name).toBe('Sans coiffeuse');
    expect(nobody.lanes).toBe(2);
    expect(nobody.cards.map((card) => card.lane)).toEqual([0, 1, 0]);
    expect(nobody.free).toEqual([]);
  });

  it('stretches for an early or a late appointment, not a cancelled one', () => {
    expect(
      layDay(
        [
          at('07:30', 60, 'awa'),
          at('18:30', 90, 'awa'),
          at('22:00', 60, 'awa', null),
        ],
        staff,
        hours,
        0,
      ),
    ).toMatchObject({ from: 420, to: 1200 });
  });

  it('knows who is served now, then who comes next', () => {
    const early = at('09:00', 60, 'awa', 'paid');
    const missed = at('10:00', 60, 'awa');
    const next = at('15:00', 60, 'awa');
    const serving = at('11:00', 60, 'awa', 'serving');
    expect(currentAppointment([next, early, missed], '12:00')).toBe(next);
    expect(currentAppointment([next, serving], '12:00')).toBe(serving);
    expect(currentAppointment([early, missed], '12:00')).toBe(missed);
    expect(currentAppointment([early], '12:00')).toBeNull();
    expect(freeText(60)).toBe('1 heure');
    expect(freeText(180)).toBe('3 heures');
    expect(freeText(90)).toBe('1 h 30');
  });
});
