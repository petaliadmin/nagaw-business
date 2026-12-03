import { expect, test, type Page } from '@playwright/test';
import { resetBackend, signInAs } from '../support/session';

/**
 * Installing on Android, once signed in (after sign-up or sign-in): never
 * before, on the public site (pwa.spec).
 */
test.beforeAll(async () => {
  await resetBackend();
});

test.use({
  viewport: { width: 412, height: 915 },
  hasTouch: true,
  isMobile: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36',
});

const INSTALL_SHEET = { name: 'Installer Nagaw Business' } as const;

/** Fires a fake `beforeinstallprompt`, as Chrome does once installable. */
async function fireInstallPrompt(page: Page) {
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    (window as unknown as { __prompts: number }).__prompts = 0;
    Object.assign(event, {
      prompt: async () => {
        (window as unknown as { __prompts: number }).__prompts += 1;
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
  });
}

test('« Installer » opens the browser’s installation, once signed in', async ({
  page,
  context,
  baseURL,
}) => {
  await signInAs(context, 'awa', baseURL!);
  await page.goto('/espace');
  // Nothing before Chrome says the app can be installed.
  await expect(page.getByRole('dialog', INSTALL_SHEET)).toHaveCount(0);
  await fireInstallPrompt(page);
  const sheet = page.getByRole('dialog', INSTALL_SHEET);
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Installer' }).click();
  await expect(sheet).toBeHidden();
  expect(
    await page.evaluate(
      () => (window as unknown as { __prompts: number }).__prompts,
    ),
  ).toBe(1);
});

test('already installed (opened as an app): nothing is offered', async ({
  page,
  context,
  baseURL,
}) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query === '(display-mode: standalone)'
        ? ({ ...original(query), matches: true } as MediaQueryList)
        : original(query);
  });
  await signInAs(context, 'awa', baseURL!);
  await page.goto('/espace');
  await fireInstallPrompt(page);
  await expect(page.getByRole('dialog', INSTALL_SHEET)).toHaveCount(0);
});
