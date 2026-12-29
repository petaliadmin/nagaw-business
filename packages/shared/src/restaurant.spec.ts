import { describe, expect, it } from 'vitest';
import {
  billShares,
  costChange,
  createMealSchema,
  dishSchema,
  dishTimer,
  dishWishes,
  isFinished,
  mealName,
  mealStateOf,
  platesPossible,
  recipeCost,
  waitText,
} from './restaurant.js';

const id = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;

describe('the names of the room', () => {
  it('says the table, or the end of the number', () => {
    const number = 'C-2026-0012';
    expect(mealName({ service: 'table', tableName: '4', number })).toBe(
      'Table 4',
    );
    expect(mealName({ service: 'table', tableName: 'Terrasse', number })).toBe(
      'Terrasse',
    );
    expect(mealName({ service: 'delivery', tableName: null, number })).toBe(
      'Livraison 12',
    );
  });

  it('tells the kitchen only what changes the plate', () => {
    expect(dishWishes({ spice: 'none', side: 'Frites', note: '' })).toBe(
      'sans piment, frites',
    );
    expect(dishWishes({ spice: 'normal', side: '', note: '' })).toBe('');
  });

  it('carries hot plates before the bill', () => {
    expect(mealStateOf({ billAskedAt: 'x', steps: ['ready'] })).toBe('ready');
    expect(mealStateOf({ billAskedAt: 'x', steps: ['served'] })).toBe('bill');
    expect(
      mealStateOf({ billAskedAt: null, steps: ['served', 'cooking'] }),
    ).toBe('cooking');
    expect(mealStateOf({ billAskedAt: null, steps: ['served'] })).toBe(
      'served',
    );
  });
});

describe('the timer', () => {
  const at = (minutes: number) =>
    dishTimer(
      { sentAt: '2026-12-29T12:00:00.000Z', minutes: 20 },
      new Date(Date.UTC(2026, 11, 29, 12, minutes, 30)),
      5,
    );
  it('is green, then gold, then red', () => {
    expect(at(14)).toEqual({ elapsed: 14, left: 6, state: 'calm' });
    expect(at(15).state).toBe('soon');
    expect(at(20)).toEqual({ elapsed: 20, left: 0, state: 'soon' });
    expect(at(25)).toEqual({ elapsed: 25, left: -5, state: 'late' });
  });
  it('never goes back in time', () => {
    expect(at(-3).elapsed).toBe(0);
  });
  it('is said in few words', () => {
    expect([0, 14, 65].map(waitText)).toEqual([
      'À l’instant',
      '14 min',
      '1 h 05',
    ]);
  });
});

describe('a shared bill', () => {
  it('gives round parts that make the bill', () => {
    expect(billShares(18_500, 4)).toEqual([4_625, 4_625, 4_625, 4_625]);
    expect(billShares(10_000, 3)).toEqual([3_350, 3_350, 3_300]);
  });
  it('never asks more than the bill, even for a small one', () => {
    for (const [total, people] of [
      [100, 7],
      [9_999, 4],
      [25, 3],
      [18_500, 11],
    ] as const) {
      const shares = billShares(total, people);
      expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
      expect(shares.every((share) => share > 0)).toBe(true);
    }
    expect(billShares(0, 4)).toEqual([]);
  });
});

describe('the cost of a plate', () => {
  it('needs every purchase price', () => {
    expect(
      recipeCost([
        { quantity: 0.25, unitCost: 3_000 },
        { quantity: 0.2, unitCost: 500 },
      ]),
    ).toBe(850);
    expect(recipeCost([{ quantity: 1, unitCost: null }])).toBeNull();
    expect(recipeCost([])).toBeNull();
  });
  it('counts the plates left with the rarest ingredient', () => {
    expect(
      platesPossible([
        { quantity: 0.2, stock: 2.4 },
        { quantity: 0.1, stock: 9 },
        { quantity: 1, stock: null },
      ]),
    ).toBe(12);
    expect(platesPossible([{ quantity: 1, stock: -3 }])).toBe(0);
    expect(platesPossible([{ quantity: 1, stock: null }])).toBeNull();
  });
  it('names what went up', () => {
    const line = (name: string, unitCost: number, writtenCost: number) => ({
      productId: id(1),
      name,
      unit: 'kg' as const,
      quantity: 0.2,
      unitCost,
      writtenCost,
    });
    const recipe = [line('Riz', 500, 500), line('Poisson', 4_000, 3_000)];
    expect(costChange({ cost: 900, writtenCost: 700, recipe })).toEqual({
      amount: 200,
      ingredient: 'Poisson',
    });
    expect(costChange({ cost: 700, writtenCost: 700, recipe })).toBeNull();
  });
  it('is finished when said so, or when nothing is left', () => {
    expect(isFinished({ finished: false, left: null })).toBe(false);
    expect(isFinished({ finished: false, left: 0 })).toBe(true);
    expect(isFinished({ finished: true, left: 4 })).toBe(true);
  });
});

describe('what is refused', () => {
  const meal = (more: object) =>
    createMealSchema.safeParse({
      clientOperationId: id(1),
      service: 'table',
      tableId: id(2),
      guests: 4,
      lines: [{ productId: id(3), quantity: 2 }],
      ...more,
    }).success;
  it('a table without people, a delivery without a place', () => {
    expect(meal({})).toBe(true);
    expect(meal({ guests: null })).toBe(false);
    expect(meal({ tableId: null })).toBe(false);
    expect(meal({ lines: [] })).toBe(false);
    const delivery = { service: 'delivery', tableId: null, guests: null };
    expect(meal(delivery)).toBe(false);
    expect(
      meal({ ...delivery, customerId: id(4), deliveryAddress: 'Ouakam' }),
    ).toBe(true);
    expect(meal({ deliveryFee: 500 })).toBe(false);
  });
  it('the same ingredient twice', () => {
    const line = { productId: id(1), quantity: 1 };
    expect(dishSchema.safeParse({ recipe: [line] }).success).toBe(true);
    expect(dishSchema.safeParse({ recipe: [line, line] }).success).toBe(false);
  });
});
