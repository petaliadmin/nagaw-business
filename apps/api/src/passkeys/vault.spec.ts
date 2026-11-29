import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { seal, unseal } from './vault.js';

describe('sealed passwords (ADR-076)', () => {
  const key = randomBytes(32);

  it('opens what it sealed, differently each time', () => {
    const a = seal(key, 'Ng1-secret');
    const b = seal(key, 'Ng1-secret');
    expect(a).not.toBe(b);
    expect(a).toMatch(/^v1\./);
    expect(a).not.toContain('Ng1-secret');
    expect(unseal(key, a)).toBe('Ng1-secret');
  });

  it('refuses another key or a changed seal', () => {
    const sealed = seal(key, 'Ng1-secret');
    expect(() => unseal(randomBytes(32), sealed)).toThrow();
    const parts = sealed.split('.');
    parts[3] = Buffer.from('autre chose').toString('base64url');
    expect(() => unseal(key, parts.join('.'))).toThrow();
    expect(() => unseal(key, 'v2.a.b.c')).toThrow(/format/);
  });
});
