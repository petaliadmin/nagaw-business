import { expect, test, type Page } from '@playwright/test';
import { expectAccessible } from '../support/a11y';
import { openCouture, resetBackend, signInAs } from '../support/session';

// Couture (ADR-087): the outfits of a workshop, over the ordinary orders,
// which have their own tests (orders).
test.beforeEach(async ({ context, baseURL }) => {
  await resetBackend();
  await openCouture();
  await signInAs(context, 'awa', baseURL!);
});
test.afterAll(resetBackend);

const shown = (page: Page, name: RegExp | string) =>
  page.getByRole('link', { name }).filter({ visible: true }).first();
const day = (shift: number) =>
  new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10);

test('the workshop opens on its tools and what waits today', async ({
  page,
}) => {
  await page.goto('/espace');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Atelier Fatou' }),
  ).toBeVisible();
  const tools = page.getByRole('navigation', { name: 'Outils', exact: true });
  await expect(tools.getByRole('link')).toHaveCount(9);
  await expect(
    tools.getByRole('link', { name: /^Commandes.*8.*en cours/ }),
  ).toBeVisible();
  const today = page.getByRole('list', { name: 'À faire aujourd’hui' });
  await expect(today).toContainText('Mme Sarr, essayage');
  await expect(today).toContainText('16 h');
  await expect(today).toContainText('Prête');
  await expectAccessible(page, 'accueil Couture');
});

test('the outfits of the workshop, step by step', async ({ page }, info) => {
  await page.goto('/espace/commandes');
  if (info.project.name === 'app-mobile') {
    const steps = page.getByRole('navigation', { name: 'Étapes de l’atelier' });
    await expect(
      steps.getByRole('link', { name: 'Couture 3' }),
    ).toHaveAttribute('aria-current', 'true');
    await steps.getByRole('link', { name: 'Prêt 2' }).click();
    await expect(page.getByRole('list', { name: 'Prêtes' })).toContainText(
      /Khady Diop.*Robe longue.*Reste 15.000.F/,
    );
  } else {
    await expect(
      page.getByText(/8 tenues, 117.000.F à recevoir/),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: /^Couture/ })).toContainText(
      /1 jour de retard/,
    );
  }
  await expect(page.getByText(/Aminata Sy attend depuis 1 jour/)).toBeVisible();
  await expectAccessible(page, 'commandes Couture');
  await shown(page, 'Essayages').click();
  await expect(page.getByRole('list', { name: 'Essayages' })).toContainText(
    /Mme Sarr.*16 h/,
  );
  await expectAccessible(page, 'essayages Couture');
});

test('an outfit goes from sewing to the ticket', async ({ page }) => {
  await page.goto('/espace/commandes');
  await shown(page, /Mme Sarr/).click();
  await expect(
    page.getByRole('heading', { level: 1, name: /^Commande C-/ }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: '5 mesures' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Prévenir WhatsApp' }),
  ).toHaveAttribute('href', /wa\.me\/22177222334.*essayage/);
  await expectAccessible(page, 'commande Couture');
  await page.getByRole('button', { name: 'Marquer « Prêt »' }).click();
  await expect(
    page.getByRole('list', { name: 'Étapes de l’atelier' }).getByText('Prêt'),
  ).toHaveAttribute('aria-current', 'step');
  await expect(page.getByText('Tenue prête')).toBeVisible();
  await page.getByRole('button', { name: 'Remettre la tenue' }).click();
  const sheet = page.getByRole('dialog', { name: 'Remettre la tenue' });
  await expect(sheet).toContainText(/À encaisser : 25.000/);
  await sheet.getByRole('button', { name: 'Remettre au client' }).click();
  await expect(page).toHaveURL(/\/espace\/ventes\//);
});

test('someone who went too fast goes back a step', async ({ page }) => {
  await page.goto('/espace/commandes');
  await shown(page, /Mme Sarr/).click();
  await page.getByRole('button', { name: 'Mettre à l’étape Coupe' }).click();
  await expect(
    page.getByRole('list', { name: 'Étapes de l’atelier' }).getByText('Coupe'),
  ).toHaveAttribute('aria-current', 'step');
});

test('the measurements of a customer, kept from one time to the next', async ({
  page,
}) => {
  await page.goto('/espace/mesures');
  const list = page.getByRole('list', { name: 'Clients et mesures' });
  await expect(list).toContainText('À mesurer');
  await expectAccessible(page, 'liste des mesures');
  await list.getByRole('link', { name: /Mme Sarr/ }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mesures de Mme Sarr' }),
  ).toBeVisible();
  const waist = page.getByLabel('Taille en centimètres');
  await expect(waist).toHaveValue('88');
  await expectAccessible(page, 'mesures Couture');
  const save = page.getByRole('button', { name: 'Enregistrer les mesures' });
  await waist.fill('beaucoup');
  await save.click();
  await expect(page.getByText('Tapez un nombre de centimètres')).toBeVisible();
  await waist.fill('90,5');
  await save.click();
  await expect(page.getByText('Mesures enregistrées.')).toBeVisible();
  await expect(
    page.getByText(/Changé depuis la fois d’avant : taille/),
  ).toBeVisible();
  await page.reload();
  await expect(waist).toHaveValue('90,5');
});

test('an order is taken in four steps, with a new customer', async ({
  page,
}) => {
  await page.goto('/espace/commandes/nouvelle');
  const next = page.getByRole('button', { name: 'Continuer' });
  await next.click();
  await expect(page.getByText('Choisissez un client.')).toBeVisible();
  await page.getByLabel('Client', { exact: true }).selectOption('nouveau');
  await page.getByLabel('Son nom').fill('Ndèye Faye');
  await expectAccessible(page, 'commande, étape 1');
  await next.click();
  await expect(
    page.getByRole('heading', { name: 'Ses mesures' }),
  ).toBeFocused();
  await page.getByLabel('Taille en centimètres').fill('74');
  await next.click();
  await page.getByLabel('Tenue', { exact: true }).fill('Robe de fête');
  await page.getByRole('radio', { name: 'Vert' }).check();
  await next.click();
  await expect(page.getByText('Tapez le prix de la tenue.')).toBeVisible();
  await page.getByLabel('Prix de la tenue').fill('30000');
  await expectAccessible(page, 'commande, étape 3');
  await next.click();
  await page.getByLabel('Promise pour le').fill(day(6));
  await page.getByLabel('Avance reçue (facultatif)').fill('10000');
  await expect(page.getByText('Reste à payer').locator('..')).toContainText(
    /20.000.F/,
  );
  await expectAccessible(page, 'commande, étape 4');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: /^Commande C-/ }),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: 'Tenues' })).toContainText(
    /Ndèye Faye.*Robe de fête, Vert/,
  );
  await expect(page.getByRole('link', { name: '1 mesure' })).toBeVisible();
});

test('nothing is wider than a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of [
    '/espace',
    '/espace/commandes',
    '/espace/mesures',
    '/espace/commandes/nouvelle',
    '/espace/commandes/dddddddd-0000-4000-8000-000000000000',
    '/espace/mesures/eeeeeeee-0000-4000-8000-000000000200',
  ]) {
    await page.goto(path);
    await expect(page.locator('[data-metier=couture]')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
      path,
    ).toBeLessThanOrEqual(0);
  }
});

test('a fabric of the workshop says whether there is enough', async ({
  page,
}) => {
  await page.goto('/espace/commandes/nouvelle');
  const next = page.getByRole('button', { name: 'Continuer' });
  // The page answers: it is ready to keep what is chosen.
  await next.click();
  await expect(page.getByText('Choisissez un client.')).toBeVisible();
  await page.getByLabel('Client', { exact: true }).selectOption({ index: 1 });
  await next.click();
  await next.click();
  await page.getByRole('button', { name: 'Grand boubou' }).click();
  await expect(page.getByLabel('Prix de la tenue')).toHaveValue('45000');
  await page.getByRole('button', { name: 'De l’atelier' }).click();
  await page.getByRole('button', { name: /^Wax or et vert 4 m/ }).click();
  await next.click();
  await expect(
    page.getByText('Dites combien de mètres il faut.'),
  ).toBeVisible();
  const meters = page.getByLabel('Mètres (facultatif)');
  await meters.fill('5,5');
  await expect(page.getByText(/Il manque 1,5 m/)).toBeVisible();
  await meters.fill('3');
  await expect(page.getByText(/Il y en a assez/)).toBeVisible();
  await expectAccessible(page, 'commande, tissu de l’atelier');
  await next.click();
  await page.getByLabel('Promise pour le').fill(day(5));
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('list', { name: 'Tenues' })).toContainText(
    /Wax or et vert.*3 m, de l’atelier/,
  );
});

test('photos of the model stay with the order', async ({ page }) => {
  await page.goto('/espace/commandes');
  await shown(page, /Mme Sarr/).click();
  await page.getByText('Photos (0)').click();
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  await page.getByLabel('Prendre ou choisir une photo').setInputFiles({
    name: 'modele.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(
    page.getByRole('img', { name: 'Aperçu de la photo' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer la photo' }).click();
  const photos = page.getByRole('list', { name: 'Photos de la commande' });
  await expect(photos.getByRole('img')).toHaveCount(1);
  await expect(page.getByText('Photos (1)')).toBeVisible();
  await expectAccessible(page, 'photos de la commande');
  await photos.getByRole('button', { name: /^Retirer/ }).click();
  await expect(page.getByText('Photos (0)')).toBeVisible();
});

test('the customer follows the outfit without an account', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/espace/commandes');
  await shown(page, /Mme Sarr/).click();
  const link = page.getByRole('link', { name: /peut suivre sa tenue/ });
  const path = new URL((await link.getAttribute('href'))!).pathname;
  expect(path).toMatch(/^\/suivi\/[0-9a-f]{40}$/);
  await expect(
    page.getByRole('link', { name: 'Prévenir WhatsApp' }),
  ).toHaveAttribute('href', new RegExp(encodeURIComponent(path)));
  // Another phone, nobody signed in.
  const visitor = await browser.newContext({
    baseURL,
    viewport: { width: 360, height: 740 },
  });
  const theirs = await visitor.newPage();
  await theirs.goto(path);
  await expect(
    theirs.getByRole('heading', { level: 1, name: /votre tenue/ }),
  ).toBeVisible();
  await expect(
    theirs
      .getByRole('listitem')
      .filter({ hasText: 'Votre tenue est en couture' }),
  ).toHaveAttribute('aria-current', 'step');
  await expect(theirs.getByText(/Essayage aujourd’hui à 16 h/)).toBeVisible();
  await expect(theirs.locator('meta[name=robots]')).toHaveAttribute(
    'content',
    /noindex/,
  );
  await expectAccessible(theirs, 'suivi du client');
  await theirs.goto(`/suivi/${'0'.repeat(40)}`);
  await expect(theirs.getByText('votre tenue')).toHaveCount(0);
  await visitor.close();
});
