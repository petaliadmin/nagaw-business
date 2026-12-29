import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/**
 * WCAG 2.2 AA check (DESIGN.md): no serious or critical violation is
 * tolerated. Minor and moderate ones are reported by axe but not blocking.
 */
export async function expectAccessible(page: Page, label: string) {
  // The title goes for an instant while a Server Action refreshes the page.
  // A page that really has none still fails here.
  await expect(page, label).toHaveTitle(/.+/);
  // The content replaces the grey shapes, then fades in: measured before, it
  // would arrive in the middle.
  await expect(
    page.getByText('Chargement…', { exact: true }).filter({ visible: true }),
    label,
  ).toHaveCount(0);
  // A page fades in for an instant: its colours are read once it is there.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== 'running' ||
          animation.effect?.getComputedTiming().endTime === Infinity,
      ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const blocking = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({
      rule: v.id,
      impact: v.impact,
      targets: v.nodes.map((n) => n.target.join(' ')),
    }));
  expect(blocking, label).toEqual([]);

  // A duplicated id sends a label (and the typed value) to the wrong field.
  const duplicated = await page.evaluate(() => {
    const seen = new Map<string, number>();
    for (const el of document.querySelectorAll('[id]'))
      seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    return [...seen].filter(([, count]) => count > 1).map(([id]) => id);
  });
  expect(duplicated, `${label} : identifiants en double`).toEqual([]);
}
