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
  // Nine pages, each analysed by axe: more than the default 30 s on a busy machine.
  test.setTimeout(120_000);
  for (const path of [
    '/',
    '/metiers/couture',
    '/metiers/restaurant',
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
// Installation offered only once signed in (after sign-up or sign-in), never
// on the public site nor the sign-in pages: see e2e/app/install-iphone.spec.
// ---------------------------------------------------------------------------

const INSTALL_SHEET = { name: 'Installer Nagaw Business' } as const;

/** Fires a fake `beforeinstallprompt`, as Chrome does once installable. */
async function fireInstallPrompt(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: async () => undefined,
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    window.dispatchEvent(event);
  });
}

test.describe('arriving on the site from an iPhone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  });

  test('nothing is offered before signing in', async ({ page }) => {
    for (const path of ['/', '/connexion', '/inscription']) {
      await page.goto(path);
      await expect(page.getByRole('main').first()).toBeVisible();
      await expect(page.getByRole('dialog', INSTALL_SHEET), path).toHaveCount(
        0,
      );
    }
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

  test('nothing is offered before signing in, even when Chrome could install', async ({
    page,
  }) => {
    await page.goto('/');
    await fireInstallPrompt(page);
    await expect(page.getByRole('dialog', INSTALL_SHEET)).toHaveCount(0);
  });
});
