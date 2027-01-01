import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { previewOf, sceneOf, TRADES } from './trades';

const inPublic = (path: string) =>
  existsSync(join(import.meta.dirname, '../../public', path));

describe('trades of the public site', () => {
  it.each(TRADES.map((trade) => [trade.name, trade] as const))(
    '%s has its picture and one screen per step',
    (_, trade) => {
      expect(inPublic(sceneOf(trade))).toBe(true);
      trade.example.steps.forEach((_step, index) =>
        expect(inPublic(previewOf(trade, index + 1))).toBe(true),
      );
    },
  );

  // A trade in preparation promises nothing for today, and says what comes.
  it.each(TRADES.map((trade) => [trade.name, trade] as const))(
    '%s says what works today only when it is ready',
    (_, trade) => {
      expect(trade.today.length > 0).toBe(trade.ready);
      if (!trade.ready) expect(trade.next.length).toBeGreaterThan(0);
    },
  );

  it('uses each address once', () => {
    expect(new Set(TRADES.map(({ slug }) => slug)).size).toBe(TRADES.length);
  });
});
