import type { Page } from '@playwright/test';

/**
 * Opens a page whose scripts wait, as on a slow phone: the fields show, and
 * nothing listens to them yet. Returns what lets the scripts arrive.
 */
export async function openSlowly(page: Page, path: string) {
  let release = () => {};
  const ready = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**/*.js*', async (route) => {
    await ready;
    await route.continue();
  });
  await page.goto(path, { waitUntil: 'commit' });
  return release;
}
