import { expect, test } from '@playwright/test';
import { expectAccessible } from './support/a11y';

test('the app is installable: manifest and icons', async ({ request }) => {
  const response = await request.get('/manifest.webmanifest');
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    name: 'Nagaw Business',
    lang: 'fr',
    start_url: '/espace',
    display: 'standalone',
  });
  const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
  }
});

test('the service worker is served uncached, as JavaScript', async ({
  request,
}) => {
  const response = await request.get('/sw.js');
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain(
    'application/javascript',
  );
  expect(response.headers()['cache-control']).toContain('no-store');
  expect(await response.text()).toContain("'nagaw-shell-'");
});

test('offline, a page that cannot load shows the offline page', async ({
  page,
  context,
}) => {
  await page.goto('/');
  // Wait until the worker controls the page (it claims clients on activate).
  await page.waitForFunction(
    () => navigator.serviceWorker?.controller !== null,
  );

  await context.setOffline(true);
  await page.goto('/connexion');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pas de connexion' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  // The connection banner says it too.
  await expect(
    page.getByRole('status').filter({ hasText: 'Pas de connexion internet' }),
  ).toBeVisible();

  await context.setOffline(false);
  await page.getByRole('button', { name: 'Réessayer' }).click();
  // The sign-in asks for the number first (ADR-076).
  await expect(
    page.getByRole('heading', { level: 1, name: 'Votre numéro' }),
  ).toBeVisible();
});

test('the connection banner appears and disappears with the network', async ({
  page,
  context,
}) => {
  await page.goto('/connexion');
  const banner = page
    .getByRole('status')
    .filter({ hasText: 'Pas de connexion internet' });
  await expect(banner).toHaveCount(0);
  await context.setOffline(true);
  await expect(banner).toBeVisible();
  await context.setOffline(false);
  await expect(banner).toHaveCount(0);
});

test('public pages meet WCAG 2.2 AA (no serious violation)', async ({
  page,
}) => {
  // Seven pages, each analysed by axe: more than the default 30 s on a busy machine.
  test.setTimeout(120_000);
  for (const path of [
    '/',
    '/connexion',
    '/inscription',
    '/mot-de-passe-oublie',
    '/hors-ligne',
    '/blog',
    '/blog/calcul-tva-18-ht-ttc',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectAccessible(page, path);
  }
});

// ---------------------------------------------------------------------------
// Installation offered on arrival on the public site, not only once signed in
// ---------------------------------------------------------------------------

const INSTALL_SHEET = { name: 'Installer Nagaw Business' } as const;

/** Fires a fake `beforeinstallprompt`, as Chrome does once installable. */
async function fireInstallPrompt(
  page: import('@playwright/test').Page,
  outcome: 'accepted' | 'dismissed',
) {
  await page.evaluate((choice) => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    (window as unknown as { __prompts: number }).__prompts = 0;
    Object.assign(event, {
      prompt: async () => {
        (window as unknown as { __prompts: number }).__prompts += 1;
      },
      userChoice: Promise.resolve({ outcome: choice }),
    });
    window.dispatchEvent(event);
  }, outcome);
}

test.describe('arriving on the site from an iPhone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  });

  test('the home page shows the steps at once, and only once', async ({
    page,
  }) => {
    await page.goto('/');
    const sheet = page.getByRole('dialog', INSTALL_SHEET);
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Ouvrir comme app web')).toBeVisible();
    // The gestures filmed, downloaded only when played.
    const video = sheet.locator('video');
    await expect(video).toBeVisible();
    await expect(video).toHaveAttribute('preload', 'none');
    await expect(video.locator('track[kind="captions"]')).toHaveAttribute(
      'srclang',
      'fr',
    );
    const source = await video.locator('source').getAttribute('src');
    expect(source).toBe('/videos/installer-iphone-safari-26.mp4');
    await expect(sheet.getByText(/Vidéo.* s · .* Mo/)).toBeVisible();
    await expectAccessible(page, 'installation depuis l’accueil');
    await sheet.getByRole('button', { name: 'J’ai compris' }).click();
    await expect(sheet).toBeHidden();
    // Closed once: not offered again on the next page.
    await page.goto('/connexion');
    await expect(page.getByRole('dialog', INSTALL_SHEET)).toBeHidden();
  });

  test('the sign-in page offers it too', async ({ page }) => {
    await page.goto('/connexion');
    await expect(page.getByRole('dialog', INSTALL_SHEET)).toBeVisible();
  });
});

test('the installation videos, their picture and captions are served', async ({
  request,
}) => {
  for (const guide of ['safari-26', 'safari']) {
    const base = `/videos/installer-iphone-${guide}`;
    const video = await request.get(`${base}.mp4`, {
      headers: { Range: 'bytes=0-1023' },
    });
    // Safari reads a video by ranges: it plays nothing without 206.
    expect(video.status(), guide).toBe(206);
    expect(video.headers()['content-type']).toContain('video/mp4');
    const poster = await request.get(`${base}.webp`);
    expect(poster.ok(), guide).toBe(true);
    const captions = await request.get(`${base}.vtt`);
    expect(captions.ok(), guide).toBe(true);
    expect(await captions.text()).toMatch(/^WEBVTT/);
  }
});

test.describe('arriving on the site from Android', () => {
  test.use({
    viewport: { width: 412, height: 915 },
    hasTouch: true,
    isMobile: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36',
  });

  test('« Installer » opens the browser’s installation', async ({ page }) => {
    await page.goto('/');
    // Nothing before Chrome says the app can be installed.
    await expect(page.getByRole('dialog', INSTALL_SHEET)).toBeHidden();
    await fireInstallPrompt(page, 'accepted');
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
  }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) =>
        query === '(display-mode: standalone)'
          ? ({ ...original(query), matches: true } as MediaQueryList)
          : original(query);
    });
    await page.goto('/');
    await fireInstallPrompt(page, 'accepted');
    await expect(page.getByRole('dialog', INSTALL_SHEET)).toBeHidden();
  });
});
