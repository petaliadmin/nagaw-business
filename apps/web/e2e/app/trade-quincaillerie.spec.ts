import { expect, test } from '@playwright/test';
import { expectAccessible } from '../support/a11y';
import { openHardware, resetBackend, signInAs } from '../support/session';

// Quincaillerie (ADR-090): from the sizes of a wall to the truck, over the
// ordinary quotes and orders, which have their own tests.
test.beforeEach(async ({ context, baseURL }) => {
  await resetBackend();
  await openHardware();
  await signInAs(context, 'awa', baseURL!);
});
test.afterAll(resetBackend);

const QUOTE = '/espace/factures/devis/dddddddd-0000-4000-8000-000000000800';
const ORDER = '/espace/commandes/dddddddd-0000-4000-8000-000000000600';
const TRUCK = '/espace/livraisons/dddddddd-0000-4000-8000-000000000700';

test('the shop opens on its tools and the quote to chase', async ({ page }) => {
  await page.goto('/espace');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Chez Modou' }),
  ).toBeVisible();
  const tools = page.getByRole('navigation', { name: 'Outils', exact: true });
  await expect(tools.getByRole('link')).toHaveCount(9);
  await expect(
    tools.getByRole('link', { name: /^Livraisons.*2.*à faire|^Livraisons.*1/ }),
  ).toBeVisible();
  const today = page.getByRole('list', { name: 'À faire aujourd’hui' });
  await expect(today).toContainText(
    /M\. Gueye, Mur de clôture, 40 m².*248.750.F.*À relancer/,
  );
  await expect(today).toContainText(/Ciment 50 kg.*14 sacs.*Racheter/);
  await expectAccessible(page, 'accueil Quincaillerie');
});

test('sizes give quantities, quantities give a quote', async ({ page }) => {
  await page.goto('/espace/chantiers');
  const needs = page.getByRole('region', { name: 'Il faut pour 40 m²' });
  await expect(needs).toContainText(/Parpaings.*En stock, 800 pièces.*525/);
  await expect(needs).toContainText(/Ciment 50 kg.*14 sacs.*10 sacs/);
  await expect(needs).toContainText(/Sable.*Pas dans vos produits.*1 m³/);
  await expectAccessible(page, 'calcul de chantier');
  await page.getByLabel('Longueur en mètres').fill('');
  await page.getByRole('button', { name: 'Faire le devis' }).click();
  await expect(page.getByText('Tapez les dimensions.')).toBeVisible();
  await page.getByLabel('Longueur en mètres').fill('40');
  await expect(
    page.getByRole('region', { name: 'Il faut pour 80 m²' }),
  ).toContainText(/Il en reste 14 sacs, à commander.*20 sacs/);
  await page.getByRole('button', { name: 'Faire le devis' }).click();

  const save = page.getByRole('button', { name: 'Enregistrer le devis' });
  await save.click();
  await expect(page.getByText('Choisissez le client.')).toBeVisible();
  await expect(page.getByLabel(/^Prix de Parpaings/)).toHaveValue('400');
  await page.getByLabel('Client', { exact: true }).selectOption({
    label: 'M. Gueye, prix de gros',
  });
  await expect(page.getByLabel(/^Prix de Parpaings/)).toHaveValue('350');
  await save.click();
  await expect(page.getByText('Tapez le prix de « Sable ».')).toBeVisible();
  await page.getByLabel(/^Prix de Sable/).fill('15000');
  // A slab on the same quote: its cement is added to the wall's.
  await page.getByRole('button', { name: 'Calculer un autre ouvrage' }).click();
  await page.getByRole('button', { name: 'Dalle', exact: true }).click();
  await page.getByLabel('Longueur en mètres').fill('5');
  await page.getByLabel('Largeur en mètres').fill('4');
  await page.getByRole('button', { name: 'Ajouter au devis' }).click();
  await expect(page.getByLabel('Quantité de Ciment 50 kg')).toHaveValue('35');
  await page.getByRole('button', { name: 'Retirer Gravier' }).click();
  await page.getByLabel('Ajouter un article').fill('Peinture blanche 20 L');
  await expect(page.getByLabel(/^Prix de Peinture/)).toHaveValue('16500');
  await page.getByLabel('Chantier').fill('Maison de Rufisque');
  await page.getByLabel(/^Prix de la livraison/).fill('10000');
  await expectAccessible(page, 'devis de chantier');
  await save.click();
  await expect(
    page.getByRole('heading', { level: 1, name: /^Devis D-/ }),
  ).toBeVisible();
  await expect(page.getByText('Maison de Rufisque')).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Articles du devis' }),
  ).toContainText(/Parpaings.*1.050 pièces, 350.F la pièce.*367.500.F/);
});

test('the quote accepted leaves in two trucks, then is paid', async ({
  page,
}) => {
  await page.goto(QUOTE);
  await expect(page.getByRole('button', { name: 'Il accepte' })).toBeVisible();
  await expectAccessible(page, 'devis Quincaillerie');
  await page.getByRole('button', { name: 'Il accepte' }).click();
  const sheet = page.getByRole('dialog', { name: 'Le client accepte' });
  await expect(sheet.getByLabel(/^Adresse du chantier/)).toHaveValue(
    'Route de Rufisque',
  );
  await sheet.getByRole('button', { name: 'Le client accepte' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: /^Commande C-/ }),
  ).toBeVisible();
  const steps = page.getByRole('list', { name: 'Étapes du chantier' });
  await expect(steps.getByText('Accepté')).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expectAccessible(page, 'commande Quincaillerie');

  await page.getByRole('button', { name: 'Préparer la livraison' }).click();
  const load = page.getByRole('dialog', { name: 'Préparer la livraison' });
  await load.getByLabel('Quantité chargée, Parpaings').fill('600');
  await load.getByRole('button', { name: 'Prévoir la livraison' }).click();
  await expect(load.getByText(/Il reste 525/).first()).toBeVisible();
  await load.getByLabel('Quantité chargée, Parpaings').fill('300');
  await load.getByLabel('Quantité chargée, Sable').fill('');
  await load.getByRole('button', { name: 'Prévoir la livraison' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Livraison 1' }),
  ).toBeVisible();
  const truck = page.getByRole('region', { name: 'Chargé dans le camion' });
  await expect(truck).toContainText(/Parpaings.*300 sur 525.*Reste 225/);
  await expect(truck).toContainText(/Ciment 50 kg.*10 sur 10.*Complet/);
  await expect(truck).toContainText(/Sable, m³.*0 sur 1.*Pas dans ce camion/);
  await expectAccessible(page, 'livraison');

  await page.getByRole('button', { name: 'Marquer « Livré »' }).click();
  const done = page.getByRole('dialog', { name: 'Marquer « Livré »' });
  await expect(done.getByLabel('Reçu par')).toHaveValue('M. Gueye');
  const pad = done.getByRole('img', { name: 'Signature (facultatif)' });
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 60, { steps: 5 });
  await page.mouse.up();
  await expect(
    done.getByRole('button', { name: 'Effacer la signature' }),
  ).toBeVisible();
  await expectAccessible(page, 'remise de la livraison');
  await done.getByRole('button', { name: 'Marquer « Livré »' }).click();
  await expect(page.getByText(/reçu par M\. Gueye/)).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Signature de M. Gueye' }),
  ).toBeVisible();

  // The rest, then the money.
  await page.getByRole('link', { name: /Chantier de M\. Gueye/ }).click();
  await page.getByRole('button', { name: 'Préparer la livraison' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Prévoir la livraison' })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Livraison 2 sur 2' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Marquer « Livré »' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Marquer « Livré »' })
    .click();
  await page.getByRole('link', { name: /Chantier de M\. Gueye/ }).click();
  await expect(steps.getByText('Livré')).toHaveAttribute(
    'aria-current',
    'step',
  );
  await page.getByRole('button', { name: /Encaisser 248.750.F/ }).click();
  await page
    .getByRole('dialog', { name: 'Encaisser' })
    .getByRole('button', { name: 'Encaisser' })
    .click();
  await expect(page).toHaveURL(/\/espace\/ventes\//);
  await page.goto('/espace/produits?q=Parpaings');
  await expect(page.getByText(/275/).first()).toBeVisible();
});

test('the board of the deliveries, one changed, one stopped', async ({
  page,
}) => {
  await page.goto('/espace/livraisons');
  await expect(page.getByRole('region', { name: 'Prévues' })).toContainText(
    /Sofia Ndour.*Keur Massar.*12 fer à béton 10, 4 ciment/,
  );
  await expect(page.getByRole('region', { name: 'À prévoir' })).toContainText(
    /Sofia Ndour.*1 article/,
  );
  await expectAccessible(page, 'livraisons');
  await page.goto(TRUCK);
  await page.getByText('Changer le chargement ou le jour').click();
  await page.getByLabel('Quantité chargée, Fer à béton 10').fill('15');
  await page.getByRole('button', { name: 'Enregistrer le chargement' }).click();
  await expect(page.getByText('15 sur 20')).toBeVisible();
  await page.getByRole('button', { name: 'Marquer « Livré »' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Marquer « Livré »' })
    .click();
  await expect(page.getByText(/^Livré le/)).toBeVisible();
  await page.goto(ORDER);
  await page.getByText('Arrêter à ce qui est livré').click();
  await page.getByRole('button', { name: 'Arrêter la commande là' }).click();
  // 15 bars at 3 500 F and 4 bags at 4 000 F.
  await expect(
    page.getByRole('button', { name: /Encaisser 68.500.F/ }),
  ).toBeVisible();
});

test('two prices, and the rates of the shop', async ({ page }) => {
  await page.goto('/espace/prix-de-gros');
  await expect(page.getByRole('region', { name: 'Vos prix' })).toContainText(
    /Parpaings.*Normal : 400.F.*350.F/,
  );
  await expect(
    page.getByRole('region', { name: 'Clients de gros' }),
  ).toContainText('M. Gueye');
  await expectAccessible(page, 'prix de gros');
  await page.getByRole('link', { name: /Ciment 50 kg.*À donner/ }).click();
  await expect(page.getByLabel('Unité').locator('option')).toContainText([
    'm³',
  ]);
  await page.getByLabel(/^Prix de gros/).fill('3800');
  await page.getByRole('button', { name: /^Enregistrer/ }).click();
  await page.waitForURL(/\/espace\/produits\/[^/]+$/);
  await page.goto('/espace/prix-de-gros');
  await expect(page.getByRole('region', { name: 'Vos prix' })).toContainText(
    /Ciment 50 kg.*3.800.F/,
  );

  await page.goto('/espace/chantiers/dosages');
  await page.getByText('Mur', { exact: true }).click();
  await page.getByLabel('Quantité, Parpaings').fill('beaucoup');
  const save = page.getByRole('button', { name: 'Enregistrer le dosage' });
  await save.first().click();
  await expect(page.getByText('Tapez une quantité')).toBeVisible();
  await page.getByLabel('Quantité, Parpaings').fill('10');
  await page.getByLabel('Casse et chutes, en %').first().fill('0');
  await expectAccessible(page, 'dosages');
  await save.first().click();
  await expect(page.getByText('Dosage enregistré.')).toBeVisible();
  await page.goto('/espace/chantiers');
  await expect(
    page.getByRole('region', { name: 'Il faut pour 40 m²' }),
  ).toContainText(/Parpaings.*400 pièces/);
});

test('nothing sticks out on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of [
    '/espace',
    '/espace/chantiers',
    '/espace/chantiers/dosages',
    '/espace/livraisons',
    '/espace/prix-de-gros',
    QUOTE,
    ORDER,
    TRUCK,
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      ),
      path,
    ).toBeLessThanOrEqual(0);
  }
});
