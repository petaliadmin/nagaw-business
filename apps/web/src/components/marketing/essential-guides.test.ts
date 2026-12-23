import { describe, expect, it } from 'vitest';
import { getArticle } from '@/lib/blog/articles';
import { ESSENTIAL_GUIDES } from './essential-guides';

// The footer links every public page to the pillar guides: a renamed or
// removed article would leave a broken link on the whole site.
describe('site footer essential guides', () => {
  it.each(ESSENTIAL_GUIDES.map(([slug]) => [slug]))(
    '%s is a published article',
    (slug) => {
      expect(getArticle(slug)).toBeDefined();
    },
  );

  it('lists each guide once', () => {
    const slugs = ESSENTIAL_GUIDES.map(([slug]) => slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});
