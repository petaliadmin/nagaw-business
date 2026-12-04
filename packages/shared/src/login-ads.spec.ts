import { describe, expect, it } from 'vitest';
import { loginAdSchema } from './login-ads.js';

describe('announcements of the sign-in page (ADR-081)', () => {
  it('fills what is left empty', () => {
    expect(loginAdSchema.parse({ title: '  Wave à 1 %  ' })).toEqual({
      title: 'Wave à 1 %',
      body: '',
      linkUrl: null,
      linkLabel: '',
      startsOn: null,
      endsOn: null,
      active: true,
      position: 0,
    });
  });

  it('accepts only https links', () => {
    for (const linkUrl of [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'http://example.com',
      'data:text/html,x',
      '//example.com',
      'https://exa mple.com',
    ])
      expect(loginAdSchema.safeParse({ title: 'x', linkUrl }).success).toBe(
        false,
      );
    expect(
      loginAdSchema.safeParse({ title: 'x', linkUrl: 'https://nagaw.sn/offre' })
        .success,
    ).toBe(true);
  });

  it('wants a link for a button, and an end after the start', () => {
    const noLink = loginAdSchema.safeParse({ title: 'x', linkLabel: 'Voir' });
    expect(noLink.error?.issues[0]?.path).toEqual(['linkUrl']);
    const backwards = loginAdSchema.safeParse({
      title: 'x',
      startsOn: '2026-12-10',
      endsOn: '2026-12-09',
    });
    expect(backwards.error?.issues[0]?.path).toEqual(['endsOn']);
    expect(
      loginAdSchema.safeParse({
        title: 'x',
        startsOn: '2026-12-10',
        endsOn: '2026-12-10',
      }).success,
    ).toBe(true);
    expect(
      loginAdSchema.safeParse({ title: 'x', startsOn: '2026-13-45' }).success,
    ).toBe(false);
  });
});
