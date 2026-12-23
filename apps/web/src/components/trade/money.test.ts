import { expect, it } from 'vitest';
import { tradeMoney } from './money';

it('writes francs short, and leaves the other currencies alone', () => {
  expect(tradeMoney(8600, 'XOF')).toBe('8\u00a0600\u00a0F');
  expect(tradeMoney(1250, 'EUR')).toBe('12,50\u00a0€');
});
