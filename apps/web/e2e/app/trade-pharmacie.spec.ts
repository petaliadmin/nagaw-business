import { expect, test } from '@playwright/test';
import { expectAccessible } from '../support/a11y';
import { openSlowly } from '../support/slow';
import { openPharmacy, resetBackend, signInAs } from '../support/session';

// Pharmacie (ADR-094): the countdown, the cabinet, the share of the
// insurance. Nothing is served before the pharmacist.
test.beforeEach(async ({ context, baseURL }) => {
  await resetBackend();
  await openPharmacy();
  await signInAs(context, 'awa', baseURL!);
});
test.afterAll(resetBackend);

const ID = 'dddddddd-0000-4000-8000-000000000';
const KANE = `/espace/ordonnances/${ID}600`;
const LOTS = `/espace/produits/${ID}500/lots`;

test('the shop opens on its tools and what cannot wait', async ({ page }) => {
  await page.goto('/espace');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pharmacie du Marché' }),
  ).toBeVisible();
  const tools = page.getByRole('navigation', { name: 'Outils', exact: true });
  await expect(tools.getByRole('link')).toHaveCount(9);
  await expect(
    tools.getByRole('link', { name: /^Ordonnances.*2.*en cours/ }),
  ).toBeVisible();
  await expect(
    tools.getByRole('link', { name: /^Péremption.*3.*à vendre vite/ }),
  ).toBeVisible();
  const today = page.getByRole('list', { name: 'À faire aujourd’hui' });
  await expect(today).toContainText(/3 lots à vendre vite.*86.000.F/);
  await expect(today).toContainText(/Ordonnance de M\. Kane.*À vérifier/);
  await expectAccessible(page, 'accueil Pharmacie');
});

test('the checkout says which lot to take, and where', async ({ page }) => {
  await page.goto('/caisse');
  const goods = page.getByRole('list', { name: 'Produits à vendre' });
  await goods.getByRole('button', { name: /Paracétamol/ }).click();
  await goods.getByRole('button', { name: /Pansements/ }).click();
  const pay = page.getByRole('button', { name: /^Encaisser 2.500.F$/ });
  // A phone pays on its own screen, a computer beside the products.
  if ((page.viewportSize()?.width ?? 0) < 1024) await pay.click();
  const lots = page.getByRole('region', { name: 'Les lots à prendre' });
  await expect(lots).toContainText(
    /Paracétamol 500 mg : prenez le lot A214 d’abord, il périme le/,
  );
  await expect(lots).toContainText(/Lot A214, prenez 1 boîte sur 36/);
  await expect(lots).toContainText('Étagère B2');
  await expect(lots).toContainText('Étagère C1');
  await expectAccessible(page, 'caisse de la pharmacie');
  if ((page.viewportSize()?.width ?? 0) < 1024)
    await page.getByRole('button', { name: 'Valider la vente' }).click();
  else await pay.click();
  await expect(
    page.getByRole('button', { name: /Vente suivante|Nouvelle vente/ }),
  ).toBeVisible();
  // Taken from the first lot, without anybody typing it.
  await expect
    .poll(async () => {
      await page.goto(LOTS);
      return page.getByText('Lot A214, 35 boîtes').count();
    })
    .toBeGreaterThan(0);
});

test('the money to save, and what to do about it', async ({ page }) => {
  await page.goto('/espace/peremption');
  await expect(page.getByText(/^86.000.F$/)).toBeVisible();
  const list = page.getByRole('list', { name: 'Lots à vendre vite' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByRole('listitem').first()).toContainText(
    /Sirop pour la toux.*20.000.F.*Lot S051.*24 jours/,
  );
  const write = page.getByRole('link', {
    name: 'Écrire à Grossiste Sandaga sur WhatsApp',
  });
  expect(decodeURIComponent((await write.getAttribute('href'))!)).toContain(
    'pouvez-vous reprendre ce lot ? Sirop pour la toux, lot S051',
  );
  await expectAccessible(page, 'péremption');
  await page
    .getByRole('button', { name: 'Signaler le lot S051 à chaque vente' })
    .click();
  await expect(page.getByText('Mis devant', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: '30 jours' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  // Broken bottles leave the stock, from this lot.
  await list.getByRole('button').click();
  const sheet = page.getByRole('dialog', { name: /lot S051/ });
  await sheet.getByText('Sortir du stock').first().click();
  await expectAccessible(page, 'que faire d’un lot');
  await sheet.getByLabel('Pourquoi ?').selectOption('damaged');
  await sheet.getByLabel('Combien ?').fill('4');
  await sheet.getByRole('button', { name: 'Sortir du stock' }).click();
  await expect(page.getByText(/^12.000.F$/).first()).toBeVisible();
});

test('a lot is put away, moved and counted', async ({ page }) => {
  await page.goto(LOTS);
  await expect(page.locator('p', { hasText: 'Étagère B2' })).toBeVisible();
  await expectAccessible(page, 'casier');
  const cabinet = page.getByRole('group', { name: 'Casier' });
  await expect(cabinet.getByRole('button')).toHaveCount(20);
  await cabinet.getByRole('button', { name: 'Étagère A2, vide' }).click();
  await expect(page.locator('p', { hasText: 'Étagère A2' })).toBeVisible();
  await page.getByRole('button', { name: 'A377', exact: true }).click();
  await expect(page.getByText('Lot A377, 40 boîtes').last()).toBeVisible();

  await page.getByText('Ranger un lot').click();
  await page.getByLabel('Numéro du lot').fill('b555');
  await page.getByLabel('Périme le').fill('2027');
  await page.getByLabel('Combien ?').fill('12');
  await page.getByRole('button', { name: 'Ranger ce lot' }).click();
  await expect(page.getByText('Donnez la date')).toBeVisible();
  await page.getByLabel('Numéro du lot').fill('b555');
  await page.getByLabel('Périme le').fill('03/2030');
  await page.getByLabel('Combien ?').fill('12');
  await page.getByLabel('Rangé où ?').selectOption('C2');
  await page.getByRole('button', { name: 'Ranger ce lot' }).click();
  await expect(page.getByText('88 boîtes en stock')).toBeVisible();
  await expect(page.getByText('Lot B555, 12 boîtes').first()).toBeVisible();

  // Fewer than thought: the others have no lot any more.
  await page.getByRole('button', { name: /Lot B555/ }).click();
  const sheet = page.getByRole('dialog', { name: /lot B555/ });
  await sheet.getByText('Recompter ce lot').click();
  await sheet.getByLabel('Combien en voyez-vous ?').fill('10');
  await sheet.getByRole('button', { name: 'Enregistrer le compte' }).click();
  await expect(page.getByText('Lot B555, 10 boîtes').first()).toBeVisible();
});

test('a prescription, from the pharmacist to the insurance', async ({
  page,
}) => {
  await page.goto(KANE);
  await expect(
    page.getByText('Le pharmacien doit vérifier avant de servir.'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Photo de l’ordonnance.*Ouvrir/ }),
  ).toBeVisible();
  const share = page.locator('dl[aria-label="Qui paie quoi"]');
  await expect(share).toContainText(/14.400.F/);
  await expect(share).toContainText(/3.600.F/);
  await expect(page.getByText('Stock bas')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Encaisser/ })).toHaveCount(0);
  await expectAccessible(page, 'ordonnance reçue');
  await page.getByRole('button', { name: 'Valider comme pharmacien' }).click();
  await expect(page.getByText(/^Vérifiée par/)).toBeVisible();

  // The insurance pays less than usual: only the share changes.
  await page.getByText('Partage avec l’assurance').click();
  await page.getByRole('button', { name: '50 %' }).click();
  await page.getByRole('button', { name: 'Enregistrer le partage' }).click();
  const pay = page.getByRole('button', { name: /^Encaisser 9.000.F$/ });
  await expect(pay).toBeVisible();
  await expectAccessible(page, 'ordonnance vérifiée');
  await pay.click();
  await page.waitForURL(/\/espace\/ventes\//);

  await page.goto('/espace/assurances');
  await expect(page.getByText('1 dossier attend')).toBeVisible();
  await expectAccessible(page, 'assurances');
  await page.getByRole('link', { name: /IPM Santé Dakar/ }).click();
  await expect(page.getByText(/assuré IPM-4821/)).toBeVisible();
  await expectAccessible(page, 'dossiers d’une assurance');
  await page.getByRole('button', { name: /^Reçu 9.000.F$/ }).click();
  await expect(page.getByText('Aucun dossier n’attend.')).toBeVisible();
  await page.goto(KANE);
  await expect(page.getByText('Tout est payé')).toBeVisible();
});

test('a medicine typed while the page is still loading is found', async ({
  page,
}) => {
  const release = await openSlowly(page, '/espace/ordonnances/nouvelle');
  await page.getByLabel('Ajouter un médicament').fill('parac');
  release();
  await expect(
    page.getByRole('list', { name: 'Médicaments trouvés' }),
  ).toContainText('Paracétamol');
});

test('a prescription is received, corrected and checked again', async ({
  page,
}) => {
  await page.goto('/espace/ordonnances');
  await expectAccessible(page, 'ordonnances');
  await page.getByRole('link', { name: 'Recevoir une ordonnance' }).click();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Recevoir l’ordonnance' }).click();
  await expect(page.getByText('Choisissez le patient')).toBeVisible();
  await page.getByLabel('Le patient').selectOption('nouveau');
  await page.getByLabel('Son nom').fill('Rama Lo');
  const search = page.getByLabel('Ajouter un médicament');
  await search.fill('paracet');
  await search.press('Enter');
  await page
    .getByRole('button', { name: 'Une boîte de plus de Paracétamol 500 mg' })
    .click();
  await search.fill('vita');
  await page.getByRole('button', { name: /Ajouter Vitamine C/ }).click();
  await page.getByLabel('Le docteur (facultatif)').fill('Dr Sarr');
  await expectAccessible(page, 'recevoir une ordonnance');
  await page.getByRole('button', { name: 'Recevoir l’ordonnance' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Ordonnance de Rama Lo' }),
  ).toBeVisible();
  await expect(page.getByText(/^Total 5.000.F$/)).toBeVisible();
  await page.getByRole('button', { name: 'Valider comme pharmacien' }).click();
  await expect(page.getByText(/^Vérifiée par/)).toBeVisible();

  await page.getByText('Corriger l’ordonnance').click();
  await page.getByRole('button', { name: 'Retirer Vitamine C' }).click();
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  // Another list: the pharmacist reads again.
  await expect(
    page.getByText('Le pharmacien doit vérifier avant de servir.'),
  ).toBeVisible();
  await expect(page.getByText(/^Total 2.000.F$/)).toBeVisible();
});

test('the owner names the pharmacist: others only wait', async ({ page }) => {
  await page.goto('/espace/ordonnances');
  await page.getByText('Pharmaciens', { exact: true }).click();
  await expectAccessible(page, 'pharmaciens');
  await page.getByRole('checkbox').nth(1).check();
  await page.getByRole('button', { name: 'Enregistrer les réglages' }).click();
  await expect(page.getByText('Réglages enregistrés.')).toBeVisible();
  await page.goto(KANE);
  await expect(page.getByText('Qui paie quoi')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Valider comme pharmacien' }),
  ).toHaveCount(0);
});

test('what is missing is ordered from its supplier', async ({ page }) => {
  await page.goto('/espace/reassort');
  const write = page.getByRole('link', {
    name: 'Commander à Grossiste Sandaga sur WhatsApp',
  });
  expect(decodeURIComponent((await write.getAttribute('href'))!)).toContain(
    '- Sels de réhydratation (reste 1 boîte)',
  );
  await expectAccessible(page, 'commandes aux fournisseurs');
});

test('an insurance is added with its usual share', async ({ page }) => {
  await page.goto('/espace/assurances');
  await page.getByText('Ajouter une assurance').click();
  await page.getByLabel('Nom de l’assurance ou de l’IPM').fill('Mutuelle Sud');
  await page.getByLabel('Ce qu’elle paie d’habitude, en %').fill('120');
  await page.getByRole('button', { name: 'Ajouter l’assurance' }).click();
  await expect(page.getByText('De 0 à 100')).toBeVisible();
  await page.getByLabel('Nom de l’assurance ou de l’IPM').fill('Mutuelle Sud');
  await page.getByLabel('Ce qu’elle paie d’habitude, en %').fill('70');
  await page.getByRole('button', { name: 'Ajouter l’assurance' }).click();
  await expect(
    page.getByRole('link', { name: /Mutuelle Sud.*70 %/ }),
  ).toBeVisible();
});

test('nothing sticks out on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of [
    '/espace',
    '/espace/peremption',
    LOTS,
    '/espace/ordonnances',
    '/espace/ordonnances/nouvelle',
    KANE,
    `/espace/ordonnances/${ID}601`,
    '/espace/assurances',
    '/espace/reassort',
    `/espace/produits/${ID}500`,
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(wider, path).toBeLessThanOrEqual(0);
  }
});
