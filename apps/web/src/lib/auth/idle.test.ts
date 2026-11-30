import { describe, expect, it } from 'vitest';
import { isIdleExpired } from './idle';

const NOW = Date.parse('2026-11-30T12:00:00Z');
const minutesAgo = (m: number) => String(NOW - m * 60_000);

describe('isIdleExpired (ADR-077)', () => {
  it('keeps a session used within the delay', () => {
    expect(isIdleExpired(minutesAgo(14), NOW, 15)).toBe(false);
    expect(isIdleExpired(minutesAgo(15), NOW, 15)).toBe(false);
  });

  it('closes a session left longer than the delay', () => {
    expect(isIdleExpired(minutesAgo(16), NOW, 15)).toBe(true);
    expect(isIdleExpired(minutesAgo(31), NOW, 30)).toBe(true);
  });

  it('never closes on a missing or unreadable moment', () => {
    expect(isIdleExpired(undefined, NOW, 15)).toBe(false);
    expect(isIdleExpired('', NOW, 15)).toBe(false);
    expect(isIdleExpired('hier', NOW, 15)).toBe(false);
  });
});
