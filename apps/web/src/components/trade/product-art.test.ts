import { describe, expect, it } from 'vitest';
import { drawingFor } from './product-art';

describe('drawing of a product', () => {
  it.each([
    'Riz 5 kg',
    'SAVON de Marseille',
    'Eau 1,5 L',
    'Lait en poudre',
    'Doliprane 500mg',
    'Sérum physiologique',
  ])('finds « %s »', (name) => expect(drawingFor(name)).not.toBeNull());

  // Whole words only: « Rizière », « Gâteau » and « Rideau » are not water.
  it.each(['Rizière', 'Gâteau', 'Rideau bleu', 'Coca 33 cl'])(
    'leaves « %s » to its letter',
    (name) => expect(drawingFor(name)).toBeNull(),
  );
});
