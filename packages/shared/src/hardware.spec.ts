import { describe, expect, it } from 'vitest';
import {
  createDeliverySchema,
  deliveryProgress,
  isAllDelivered,
  signatureSchema,
  WORKSITE_DEFAULTS,
  worksiteNeeds,
  worksiteSettingsSchema,
  worksiteStepOf,
  worksiteTitle,
} from './hardware.js';

const size = { length: 20, side: 2, thickness: 0 };
const cement = '11111111-1111-4111-8111-111111111111';

describe('what a worksite needs', () => {
  it('counts the wall of the mock-up, breakage included', () => {
    expect(
      worksiteNeeds(size, WORKSITE_DEFAULTS.recipes.wall).map(
        ({ material, quantity }) => [material.label, quantity],
      ),
    ).toEqual([
      ['Parpaings', 525],
      ['Ciment 50 kg', 10],
      ['Sable', 1],
    ]);
    expect(worksiteTitle('wall', size)).toBe('Mur de 20 m sur 2 m, 40 m²');
  });

  it('counts a slab by its volume', () => {
    const slab = { length: 5, side: 4, thickness: 10 };
    const needs = worksiteNeeds(slab, WORKSITE_DEFAULTS.recipes.slab);
    // 2 m³, 5 % more: 14,7 bags are 15.
    expect(needs[0]!.quantity).toBe(15);
    expect(needs[1]!.quantity).toBe(1);
    expect(worksiteTitle('slab', slab)).toBe(
      'Dalle de 5 m sur 4 m, 20 m², 10 cm',
    );
  });

  it('has defaults that its own rules accept', () => {
    expect(worksiteSettingsSchema.parse(WORKSITE_DEFAULTS)).toEqual(
      WORKSITE_DEFAULTS,
    );
  });
});

describe('an order delivered in several times', () => {
  const lines = [
    { productId: cement, label: 'Ciment', unit: 'sac', quantity: 6 },
    { productId: cement, label: 'Ciment', unit: 'sac', quantity: 4 },
    { productId: null, label: 'Sable', unit: 'm3', quantity: 1.5 },
    { productId: null, label: 'Livraison', unit: 'prestation', quantity: 1 },
  ] as const;

  it('adds the same goods, leaves the services out', () => {
    const rows = deliveryProgress(lines, [
      { status: 'delivered', lines: [{ key: cement, quantity: 7 }] },
      { status: 'planned', lines: [{ key: cement, quantity: 2 }] },
      { status: 'cancelled', lines: [{ key: 'libre:Sable', quantity: 1 }] },
    ]);
    expect(rows).toMatchObject([
      { key: cement, ordered: 10, delivered: 7, planned: 2, left: 1 },
      { key: 'libre:Sable', ordered: 1.5, delivered: 0, planned: 0, left: 1.5 },
    ]);
    expect(isAllDelivered(rows)).toBe(false);
    expect(isAllDelivered([])).toBe(false);
  });

  it('reads the step from the status', () => {
    expect(worksiteStepOf('received')).toBe('accepted');
    expect(worksiteStepOf('in_preparation')).toBe('accepted');
    expect(worksiteStepOf('ready')).toBe('delivered');
    expect(worksiteStepOf('delivered')).toBe('paid');
    expect(worksiteStepOf('cancelled')).toBeNull();
  });

  it('refuses an empty truck, an article twice, a scribble too long', () => {
    const delivery = {
      clientOperationId: cement,
      plannedOn: '2027-01-05',
      lines: [{ key: cement, quantity: 1 }],
    };
    expect(createDeliverySchema.safeParse(delivery).success).toBe(true);
    for (const bad of [
      [],
      [delivery.lines[0], delivery.lines[0]],
      [{ key: cement, quantity: 0 }],
    ])
      expect(
        createDeliverySchema.safeParse({ ...delivery, lines: bad }).success,
      ).toBe(false);
    expect(signatureSchema.safeParse([[1, 2, 3, 4]]).success).toBe(true);
    expect(signatureSchema.safeParse([[1, 2, 3]]).success).toBe(false);
    expect(
      signatureSchema.safeParse(Array(8).fill(Array(1000).fill(1))).success,
    ).toBe(false);
  });
});
