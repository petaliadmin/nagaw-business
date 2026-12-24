import { WORKSITE_DEFAULTS, worksiteNeeds } from '@nagaw/shared';
import { describe, expect, it } from 'vitest';
import {
  addNeeds,
  goodsWords,
  priceFor,
  productOf,
  stockWords,
  type WorksiteProduct,
} from './hardware';

const product = (over: Partial<WorksiteProduct> = {}): WorksiteProduct => ({
  id: 'ciment',
  name: 'Ciment  50 KG',
  unit: 'sac',
  salePrice: 4000,
  wholesalePrice: 3800,
  stock: 14,
  taxRateBasisPoints: null,
  ...over,
});
const wall = worksiteNeeds(
  { length: 20, side: 2, thickness: 0 },
  WORKSITE_DEFAULTS.recipes.wall,
);

describe('a hardware shop', () => {
  it('finds the product of a material by its name, in the same unit', () => {
    const cement = {
      productId: null,
      label: 'Ciment 50 kg',
      unit: 'sac',
    } as const;
    expect(productOf(cement, [product()])?.id).toBe('ciment');
    expect(productOf(cement, [product({ unit: 'kg' })])).toBeNull();
    expect(
      productOf({ ...cement, productId: 'autre' }, [
        product(),
        product({ id: 'autre', name: 'Ciment 42,5' }),
      ])?.id,
    ).toBe('autre');
  });

  it('gives the wholesale price to those who have it', () => {
    expect(priceFor(product(), true)).toBe(3800);
    expect(priceFor(product(), false)).toBe(4000);
    expect(priceFor(product({ wholesalePrice: null }), true)).toBe(4000);
  });

  it('says what is in stock', () => {
    expect(stockWords(product(), 10)).toEqual({
      text: 'En stock, 14 sacs',
      enough: true,
    });
    expect(stockWords(product(), 20).enough).toBe(false);
    expect(stockWords(product({ stock: 0 }), 1).text).toBe('À commander');
    expect(stockWords(null, 1).text).toBe('Pas dans vos produits');
  });

  it('adds a second wall to the first', () => {
    const once = addNeeds([], wall, [product()]);
    expect(once).toMatchObject([
      { key: 'libre:Parpaings', quantity: '525', price: '' },
      { key: 'ciment', productId: 'ciment', quantity: '10', price: null },
      { key: 'libre:Sable', quantity: '1' },
    ]);
    const twice = addNeeds(once, wall, [product()]);
    expect(twice.map((line) => line.quantity)).toEqual(['1050', '20', '2']);
  });

  it('names the unit only when it helps', () => {
    expect(goodsWords('Parpaings', 'piece')).toBe('Parpaings');
    expect(goodsWords('Sable', 'm3')).toBe('Sable, m³');
  });
});
