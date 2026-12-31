import { afterEach, expect, it, vi } from 'vitest';
import { defaultTrade } from './default-trade';

afterEach(() => vi.unstubAllEnvs());

it.each([
  ['commerce', 'commerce'],
  ['pharmacie', 'pharmacie'],
  // Unknown or unset: the common screens.
  ['autre', null],
  ['', null],
])('reads DEFAULT_TRADE « %s » as %s', (value, trade) => {
  vi.stubEnv('DEFAULT_TRADE', value);
  expect(defaultTrade()).toBe(trade);
});
