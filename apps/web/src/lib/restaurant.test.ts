import type { DishDto } from '@nagaw/shared';
import { describe, expect, it } from 'vitest';
import {
  addPlate,
  countOf,
  notedTotal,
  notedWords,
  plainPlate,
  removePlate,
  scarce,
  sectionsOf,
  serviceView,
  wishPlate,
} from './restaurant';

const dish = (more: Partial<DishDto> = {}): DishDto => ({
  productId: 'yassa',
  name: 'Yassa poulet',
  section: 'Plats',
  price: 3_000,
  onMenu: true,
  minutes: null,
  spicy: true,
  sides: ['Riz', 'Frites'],
  portions: null,
  finished: false,
  sentToday: 0,
  left: null,
  recipe: [],
  cost: null,
  writtenCost: null,
  ...more,
});

describe('noting an order (ADR-092)', () => {
  const yassa = dish();
  const plain = plainPlate(yassa);
  const mild = { ...plain, spice: 'none' as const };

  it('adds the same plates together, and the others apart', () => {
    let noted = addPlate([], 'yassa', plain);
    noted = addPlate(noted, 'yassa', plain);
    expect(noted).toHaveLength(1);
    expect(countOf(noted, 'yassa')).toBe(2);
    // One of the two is without pepper: still two plates.
    noted = wishPlate(noted, yassa, mild);
    expect(countOf(noted, 'yassa')).toBe(2);
    expect(notedWords(noted, yassa)).toBe('1 riz ; 1 sans piment, riz');
    expect(notedTotal(noted, [yassa])).toBe(6_000);
    // No plain plate left to change: a new one.
    noted = wishPlate(wishPlate(noted, yassa, mild), yassa, mild);
    expect(noted).toEqual([{ productId: 'yassa', quantity: 3, ...mild }]);
  });

  it('takes off the last one noted', () => {
    const noted = wishPlate(addPlate([], 'yassa', plain), yassa, mild);
    const both = addPlate(noted, 'yassa', plain);
    expect(removePlate(both, 'yassa')).toEqual(noted);
    expect(removePlate(noted, 'yassa')).toEqual([]);
    expect(removePlate([], 'yassa')).toEqual([]);
  });

  it('reads the card', () => {
    const card = [
      yassa,
      dish({ productId: 'thieb', left: 12 }),
      dish({ productId: 'mafe', left: 0 }),
      dish({ productId: 'eau', section: null }),
    ];
    expect(sectionsOf(card)).toEqual(['Plats', 'Autres']);
    expect(scarce(card)?.productId).toBe('thieb');
    expect(scarce([yassa])).toBeNull();
    expect(serviceView('livraison')).toBe('livraison');
    expect(serviceView('x')).toBe('salle');
  });
});
