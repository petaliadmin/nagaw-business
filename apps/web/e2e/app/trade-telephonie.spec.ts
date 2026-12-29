import { expect, test } from '@playwright/test';
import { expectAccessible } from '../support/a11y';
import { openPhones, resetBackend, signInAs } from '../support/session';

// Téléphonie (ADR-091): one phone by its IMEI, sold and guaranteed, and the
// repairs over the ordinary orders, which have their own tests.
test.beforeEach(async ({ context, baseURL }) => {
  await resetBackend();
  await openPhones();
  await signInAs(context, 'awa', baseURL!);
});
test.afterAll(resetBackend);

const ID = 'dddddddd-0000-4000-8000-000000000';
const token = (id: string) => id.replace(/-/g, '').padEnd(40, '0');
const phone = (n: number) => `/espace/telephones/${ID}90${n}`;
const repair = (n: number) => `/espace/commandes/${ID}60${n}`;

test('the shop opens on its tools and what cannot wait', async ({ page }) => {
  await page.goto('/espace');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Chez Touba Mobile' }),
  ).toBeVisible();
  const tools = page.getByRole('navigation', { name: 'Outils', exact: true });
  await expect(tools.getByRole('link')).toHaveCount(9);
  await expect(
    tools.getByRole('link', { name: /^Réparations.*5.*en cours/ }),
  ).toBeVisible();
  const today = page.getByRole('list', { name: 'À faire aujourd’hui' });
  await expect(today).toContainText(/Moussa Ba.*Réparation finie.*Prévenir/);
  await expect(today).toContainText(
    /Batterie 64 Go, en rupture.*2 réparations attendent.*Commander/,
  );
  await expect(today).toContainText(/Awa Sy.*15.000.F.*Rappeler/);
  await expectAccessible(page, 'accueil Téléphonie');
});

test('a phone sold by its IMEI, in three payments, gets its passport', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/espace/telephones/vendre');
  const imei = page.getByLabel('IMEI', { exact: true });
  await imei.fill('49 015420 323751 9');
  await expect(page.getByText(/Ce numéro n’est pas un IMEI/)).toBeVisible();
  await imei.fill('49 015420 323751 8');
  await expectAccessible(page, 'recherche par IMEI');
  await page.getByRole('button', { name: 'Trouver ce téléphone' }).click();
  await expect(page.getByText('Téléphone 128 Go, bleu')).toBeVisible();
  await expect(page.getByText('IMEI 49 015420 323751 8')).toBeVisible();
  await page.getByRole('button', { name: '3 fois' }).click();
  await expect(page.getByText(/30.000.F par mois/)).toBeVisible();
  await expectAccessible(page, 'vente d’un téléphone');
  await page.getByRole('button', { name: /Encaisser 35.000.F/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Encaisser' });
  await expect(sheet.getByText(/Il devra 60.000.F/)).toBeVisible();
  await sheet.getByRole('button', { name: /^Encaisser/ }).click();
  await expect(sheet.getByText(/Choisissez le client/).first()).toBeVisible();
  await sheet.getByLabel('Client').selectOption({ index: 1 });
  await sheet.getByRole('button', { name: /^Encaisser/ }).click();

  await expect(
    page.getByRole('heading', { level: 1, name: 'Passeport de l’appareil' }),
  ).toBeVisible();
  await expect(page.getByText('Sous garantie', { exact: true })).toBeVisible();
  await expect(page.getByText('Versements prévus')).toBeVisible();
  await expect(page.getByText(/Contrôlé, 12 points/)).toBeVisible();
  const give = page.getByRole('link', { name: 'Donner le passeport' });
  await expect(give).toHaveAttribute('href', /passeport/);
  await expectAccessible(page, 'passeport');

  // Behind the QR, without a session: the phone, not the customer.
  const stranger = await browser.newContext({ baseURL });
  const outside = await stranger.newPage();
  await outside.goto(`/passeport/${token(`${ID}900`)}`);
  await expect(outside.getByText('jours restants')).toBeVisible();
  const shown = await outside.locator('main').innerText();
  for (const secret of ['Cheikh', 'Sandaga', '490154203237518', '95 000'])
    expect(shown).not.toContain(secret);
  await expectAccessible(outside, 'passeport public');
  await stranger.close();

  // The same number again: already sold.
  await page.goto('/espace/telephones/vendre?imei=490154203237518');
  await expect(
    page.getByText(/vous avez déjà vendu ce téléphone/),
  ).toBeVisible();
});

test('a repair, from the counter to the money', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/espace/commandes/nouvelle');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Client', { exact: true }).selectOption('nouveau');
  await page.getByLabel('Son nom').fill('Binta Fall');
  await page.getByLabel('Quel téléphone ?').fill('Téléphone vert');
  await page.getByLabel(/^Qu’est-ce qui ne va pas/).fill('code 4521');
  await page.getByText('Chargeur', { exact: true }).click();
  await page.getByRole('button', { name: 'Déposer le téléphone' }).click();
  await expect(
    page.getByText('Ne notez jamais le code du téléphone.').first(),
  ).toBeVisible();
  await page.getByLabel(/^Qu’est-ce qui ne va pas/).fill('Écran noir');
  await expectAccessible(page, 'dépôt d’un téléphone');
  await page.getByRole('button', { name: 'Déposer le téléphone' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: /^Réparation C-/ }),
  ).toBeVisible();
  await expect(
    page.getByText('Le prix vient après le diagnostic'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Commencer le diagnostic' }).click();
  const steps = page.getByRole('list', { name: 'Étapes de la réparation' });
  await expect(steps.getByText('Diagnostic')).toHaveAttribute(
    'aria-current',
    'step',
  );

  // What is broken is touched, the price builds up.
  const broken = page.getByRole('group', { name: 'Ce qui est cassé' });
  if (!(await broken.isVisible()))
    await page.getByText('Donner le prix').click();
  await broken.getByRole('button', { name: 'Écran' }).click();
  await expect(page.getByLabel('Prix, Écran neuf')).toHaveValue('25000');
  await page
    .getByLabel('Pièce du stock, Écran neuf')
    .selectOption({ label: 'Écran 64 Go, reste 3' });
  await expectAccessible(page, 'diagnostic');
  await page.getByRole('button', { name: 'Enregistrer le prix' }).click();
  await expect(page.getByText(/n’a pas encore accepté ce prix/)).toBeVisible();

  // The customer says yes on their own page.
  const id = page.url().split('/').at(-1)!;
  const stranger = await browser.newContext({ baseURL });
  const outside = await stranger.newPage();
  await outside.goto(`/reparation/${token(id)}`);
  await expect(outside.getByText('Binta, votre téléphone')).toBeVisible();
  await expectAccessible(outside, 'suivi public');
  await outside.getByRole('button', { name: /J’accepte 30.000/ }).click();
  await expect(outside.getByText(/Vous avez accepté ce prix/)).toBeVisible();
  await stranger.close();

  await page.reload();
  await expect(
    page.getByText(/Binta a accepté le prix par son lien/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Commencer la réparation' }).click();
  await page.getByRole('button', { name: 'Marquer « Prêt »' }).click();
  await page.getByRole('button', { name: /Encaisser 30.000.F/ }).click();
  await page
    .getByRole('dialog', { name: 'Encaisser' })
    .getByRole('button', { name: 'Encaisser' })
    .click();
  await expect(page).toHaveURL(/\/espace\/ventes\//);
});

test('the bench, one repair, and what the parts miss', async ({ page }) => {
  await page.goto('/espace/commandes');
  await expect(page.getByRole('list', { name: 'Téléphones' })).toContainText(
    /Awa Sy.*1 jour de retard.*Diagnostic/,
  );
  await expectAccessible(page, 'réparations');
  await page.getByRole('link', { name: /^Prêt 1/ }).click();
  await expect(
    page.getByRole('list', { name: 'Téléphones' }).getByRole('listitem'),
  ).toHaveCount(1);
  await page.goto(repair(0));
  await expect(page.getByText(/Écran neuf, par Abdou/)).toBeVisible();
  await expect(
    page.getByText(/Cheikh a accepté le prix par son lien/),
  ).toBeVisible();
  await expect(page.getByText(/^20.000.F$/)).toBeVisible();
  await expectAccessible(page, 'fiche de réparation');
  await page.goto('/espace/pieces');
  await expect(
    page.getByRole('region', { name: 'Pour les réparations en cours' }),
  ).toContainText(/Batterie 64 Go.*Il en faut 2, il en reste 0.*Commander/);
  await expectAccessible(page, 'pièces');
});

test('phones added, checked, and the guarantees that run', async ({ page }) => {
  await page.goto('/espace/telephones/ajouter?imei=353270040791214');
  await page
    .getByLabel('Quel modèle ?')
    .selectOption({ label: 'Téléphone 64 Go, noir, 2 en stock' });
  await page.getByRole('button', { name: 'Non, ajoutez-le' }).click();
  await expectAccessible(page, 'ajout d’un téléphone');
  await page.getByRole('button', { name: 'Ajouter ce téléphone' }).click();
  await expect(page.getByText('En boutique', { exact: true })).toBeVisible();
  await page.getByText('Contrôle en 12 points').click();
  const points = page.getByRole('group', { name: 'Touchez ce qui marche' });
  for (const point of await points.getByRole('button').all())
    await point.click();
  await expect(page.getByText('Bon pour la vente')).toBeVisible();
  await expectAccessible(page, 'contrôle en 12 points');
  await page.getByRole('button', { name: 'Enregistrer le contrôle' }).click();
  await expect(page.getByText('Contrôlé, 12 points')).toBeVisible();

  await page.goto('/espace/telephones');
  await expect(page.getByRole('list', { name: 'En boutique' })).toContainText(
    /Neuf, 3 en stock/,
  );
  await expectAccessible(page, 'téléphones');
  await page.goto('/espace/garanties');
  await expect(
    page.getByRole('list', { name: 'Téléphones garantis' }),
  ).toContainText(/jours restants.*Téléphone 64 Go, noir.*Awa Sy/);
  await expectAccessible(page, 'garanties');
  await page.goto('/espace/passeports');
  await page.getByLabel('IMEI', { exact: true }).fill('356938035643809');
  await expectAccessible(page, 'passeports');
  await page.getByRole('button', { name: 'Ouvrir le passeport' }).click();
  await expect(page).toHaveURL(new RegExp(`${ID}901$`));
});

test('the prices of the shop', async ({ page }) => {
  await page.goto('/espace/telephones/tarifs');
  await page.getByLabel('Écran : prix habituel').fill('27000');
  await page.getByLabel(/^Payer un téléphone en combien/).fill('1');
  await expectAccessible(page, 'tarifs');
  await page.getByRole('button', { name: 'Enregistrer les tarifs' }).click();
  await expect(page.getByText('Tarifs enregistrés.')).toBeVisible();
  await page.goto(`${phone(0)}/vendre`);
  await expect(page.getByText('IMEI 49 015420 323751 8')).toBeVisible();
  await expect(page.getByText('Payer en plusieurs fois')).toHaveCount(0);
});

test('nothing sticks out on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of [
    '/espace',
    '/espace/commandes',
    '/espace/commandes/nouvelle',
    repair(0),
    repair(1),
    '/espace/telephones',
    '/espace/telephones/ajouter',
    '/espace/telephones/vendre',
    '/espace/telephones/tarifs',
    phone(0),
    phone(1),
    `${phone(0)}/vendre`,
    '/espace/passeports',
    '/espace/garanties',
    '/espace/pieces',
    `/passeport/${token(`${ID}901`)}`,
    `/reparation/${token(`${ID}602`)}`,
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
