import { expect, test, type Page } from '@playwright/test';
import { expectAccessible } from '../support/a11y';
import { openRestaurant, resetBackend, signInAs } from '../support/session';

// Restaurant (ADR-092): the room, the kitchen and the card, over the
// ordinary orders, which have their own tests.
test.beforeEach(async ({ context, baseURL }) => {
  await resetBackend();
  await openRestaurant();
  await signInAs(context, 'awa', baseURL!);
});
test.afterAll(resetBackend);

const ID = 'dddddddd-0000-4000-8000-000000000';
const meal = (n: number) =>
  `/espace/commandes/${ID}6${String(n).padStart(2, '0')}`;
const table = (n: number) =>
  `/espace/salle/${ID}7${String(n - 1).padStart(2, '0')}`;
const tables = (page: Page) => page.getByRole('list', { name: 'Tables' });

test('the shop opens on its tools and what cannot wait', async ({ page }) => {
  await page.goto('/espace');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Chez Teranga' }),
  ).toBeVisible();
  const tools = page.getByRole('navigation', { name: 'Outils', exact: true });
  await expect(tools.getByRole('link')).toHaveCount(9);
  await expect(
    tools.getByRole('link', { name: /^Salle.*6.*occupées/ }),
  ).toBeVisible();
  await expect(
    tools.getByRole('link', { name: /^Cuisine.*3.*à préparer/ }),
  ).toBeVisible();
  const today = page.getByRole('list', { name: 'À faire aujourd’hui' });
  await expect(today).toContainText(/Table 8.*6 personnes.*À servir/);
  await expect(today).toContainText(/Table 7.*18.500.F.*Veut payer/);
  await expect(today).toContainText(/Riz brisé.*Pour 12 plats.*Racheter/);
  await expectAccessible(page, 'accueil Restaurant');
});

test('a table is taken, its order goes to the kitchen', async ({ page }) => {
  await page.goto('/espace/salle');
  await expect(tables(page).getByRole('link')).toHaveCount(12);
  await expect(
    tables(page).getByRole('link', { name: /Table 7 .*18.500.F.*veut payer/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Servir la table 8' }),
  ).toBeVisible();
  await expectAccessible(page, 'salle');

  // Two people: the chairs, then the dishes.
  await tables(page)
    .getByRole('link', { name: /Table 2 .*Libre/ })
    .click();
  await expect(page.getByText('Touchez les chaises occupées')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Prendre la commande' }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Chaise 1' }).click();
  await page.getByRole('button', { name: 'Chaise 3' }).click();
  await expect(page.getByText('Encore 2 places libres')).toBeVisible();
  await expectAccessible(page, 'table à couverts');
  await page.getByRole('button', { name: 'Prendre la commande' }).click();

  await page.getByRole('button', { name: 'Plus, Thiéboudienne' }).click();
  await page.getByRole('button', { name: 'Plus, Yassa poulet' }).click();
  await page.getByRole('button', { name: 'Plus, Yassa poulet' }).click();
  await expect(
    page.getByText(/Thiéboudienne : encore 13 parts aujourd’hui/),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Piment, à côté… pour Yassa poulet' })
    .click();
  const wishes = page.getByRole('dialog', { name: 'Yassa poulet' });
  await wishes.getByRole('button', { name: 'Sans piment' }).click();
  await wishes.getByRole('button', { name: 'Frites' }).click();
  await wishes.getByLabel('Un mot pour la cuisine').fill('Sans oignon');
  await expect(wishes).toContainText('sans piment, frites, Sans oignon');
  await expectAccessible(page, 'dose de piment');
  await wishes.getByRole('button', { name: 'Changer 1 part' }).click();
  await expect(page.getByLabel('Nombre, Yassa poulet')).toHaveText('2');
  await page.getByRole('button', { name: 'Boissons' }).click();
  await page.getByRole('button', { name: 'Plus, Bissap' }).click();
  await expect(page.getByText('2 personnes, 4 articles')).toBeVisible();
  await expect(page.getByText(/^9.000.F$/)).toBeVisible();
  await expectAccessible(page, 'prise de commande');
  await page.getByRole('button', { name: 'Envoyer en cuisine' }).click();

  await expect(
    page.getByRole('heading', { level: 1, name: 'Table 2' }),
  ).toBeVisible();
  await expect(page.getByRole('timer')).toHaveAccessibleName(
    '30 minutes restantes sur 30',
  );
  await expectAccessible(page, 'repas');

  // They order twice more: each time a new ticket, never the last one again.
  for (const position of [2, 3]) {
    await page.getByRole('link', { name: 'Ajouter des plats' }).click();
    await expect(page.getByLabel('Nombre, Mafé')).toHaveText('0');
    await page.getByRole('button', { name: 'Plus, Mafé' }).click();
    await page.getByRole('button', { name: 'Envoyer en cuisine' }).click();
    await expect(page.getByText(`Bon ${position}`)).toBeVisible();
  }
  await expect(page.getByLabel('Addition', { exact: true })).toContainText(
    /14.000.F/,
  );

  await page.goto('/espace/cuisine');
  const wall = page.getByRole('list', { name: 'À préparer' });
  await expect(wall.getByText('Table 2')).toHaveCount(3);
  await expect(wall).toContainText('sans piment, frites, Sans oignon');
});

test('the kitchen: late first, ready, then served', async ({ page }) => {
  await page.goto('/espace/cuisine');
  const wall = page.getByRole('list', { name: 'À préparer' });
  await expect(wall.getByRole('listitem').first()).toContainText(
    /Table 1.*25 min, en retard/,
  );
  await expect(page.getByText(/ce plat rapporte 200.F de moins/)).toBeVisible();
  await expectAccessible(page, 'cuisine');
  await page.getByRole('button', { name: 'Table 1 : c’est prêt' }).click();
  await expect(page.getByRole('link', { name: 'À préparer 2' })).toBeVisible();
  await page.getByRole('link', { name: 'Prêt 3' }).click();
  await expect(page.getByRole('list', { name: 'Prêts' })).toContainText(
    'Table 1',
  );
  await expectAccessible(page, 'plats prêts');
  await page.getByRole('button', { name: 'Table 1 : servi' }).click();
  await expect(page.getByRole('link', { name: 'Prêt 2' })).toBeVisible();
});

test('four people share the bill, the table is free again', async ({
  page,
}) => {
  await page.goto(meal(3));
  await expect(page.getByText('Veut payer')).toBeVisible();
  await page.getByText('Partager l’addition').click();
  const share = page.getByRole('button', { name: /^Encaisser une part/ });
  await expect(share).toHaveText(/4.625.F/);
  await expectAccessible(page, 'addition partagée');
  await share.click();
  await expect(page.getByText('Encore à payer')).toBeVisible();
  await expect(page.getByLabel('Addition', { exact: true })).toContainText(
    /Déjà payé.*4.625.F.*Reste à payer.*13.875.F/,
  );
  // The three others together.
  await page.getByRole('button', { name: /^Encaisser 13.875.F/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Encaisser' });
  await sheet.getByRole('button', { name: 'Encaisser', exact: true }).click();
  await expect(page).toHaveURL(/\/espace\/ventes\//);
  await page.goto('/espace/salle');
  await expect(
    tables(page).getByRole('link', { name: /Table 7 .*Libre/ }),
  ).toBeVisible();
});

test('hot plates are carried first; a dish is taken off', async ({ page }) => {
  await page.goto(meal(4));
  await page.getByRole('button', { name: 'Table 8 : c’est servi' }).click();
  await expect(
    page.getByRole('button', { name: /^Encaisser 6.000.F/ }),
  ).toBeVisible();
  await page.goto(meal(13));
  await page.getByRole('button', { name: 'Retirer 1 yassa poulet' }).click();
  await page
    .getByRole('dialog', { name: 'Retirer ce plat ?' })
    .getByRole('button', { name: 'Retirer le plat' })
    .click();
  await expect(page.getByLabel('Addition', { exact: true })).not.toContainText(
    'Yassa',
  );
  // The last one is not taken off: the meal is cancelled instead.
  await page.getByRole('button', { name: 'Retirer 2 thiéboudienne' }).click();
  await page.getByRole('button', { name: 'Retirer le plat' }).click();
  await expect(page.getByText(/annulez plutôt le repas/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Fermer' }).click();
  // They move to a free table.
  await page.getByText('Changer de table').click();
  await page.getByLabel('Table', { exact: true }).selectOption('Table 9');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Table 9' }),
  ).toBeVisible();
});

test('a delivery needs someone and somewhere', async ({ page }) => {
  await page.goto('/espace/salle?vue=livraison');
  await expect(page.getByRole('list', { name: 'Livraison' })).toContainText(
    /Livraison 12.*Fatou Ndiaye/,
  );
  await page.getByRole('link', { name: 'Prendre une livraison' }).click();
  await page.getByRole('button', { name: 'Plus, Mafé' }).click();
  await page.getByRole('button', { name: 'Livrer à…' }).click();
  const sheet = page.getByRole('dialog', { name: 'Livrer' });
  await sheet.getByRole('button', { name: 'Envoyer en cuisine' }).click();
  await expect(sheet.getByText('Où faut-il livrer ?').first()).toBeVisible();
  await expectAccessible(page, 'livraison');
  await sheet.getByLabel('Client').selectOption({ index: 1 });
  await sheet.getByLabel('Où livrer ?').fill('Ouakam');
  await sheet.getByLabel('Frais de livraison (facultatif)').fill('1000');
  await sheet.getByRole('button', { name: 'Envoyer en cuisine' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Livraison 15' }),
  ).toBeVisible();
  await expect(page.getByLabel('Addition', { exact: true })).toContainText(
    /3.500.F/,
  );
});

test('the card: a dish is over, another is added and costed', async ({
  page,
}) => {
  await page.goto('/espace/carte');
  await expect(page.getByRole('button', { name: /^Mafé/ })).toBeVisible();
  await expectAccessible(page, 'menu du jour');
  await page.getByRole('button', { name: /^Mafé/ }).click();
  await page
    .getByRole('button', { name: 'C’est fini pour aujourd’hui' })
    .click();
  await expect(
    page.getByText('Un plat est fini pour aujourd’hui'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Fermer' }).click();

  await page.getByRole('link', { name: 'Ajouter un plat' }).click();
  await page.getByLabel('Nom du plat').fill('Caldou');
  await page.getByLabel('Prix').fill('2000');
  await page.getByLabel('À côté, au choix (facultatif)').fill('Riz, Fonio');
  await expectAccessible(page, 'nouveau plat');
  await page.getByRole('button', { name: 'Mettre à la carte' }).click();
  await expect(page.getByRole('button', { name: /^Caldou/ })).toBeVisible();

  await page.goto('/espace/carte/couts');
  await expect(
    page.getByRole('list').filter({ hasText: 'Coûte' }),
  ).toContainText(/Thiéboudienne.*Coûte 1.050.F.*1.450.F.*58 %/);
  await expectAccessible(page, 'coût des plats');
  await page.getByRole('link', { name: /^Caldou/ }).click();
  await page
    .getByLabel('Ajouter un ingrédient')
    .selectOption({ label: 'Poisson (kg)' });
  await page.getByLabel('Poisson, kg').fill('0,3');
  await expect(page.getByRole('status')).toContainText(/1.140.F/);
  await expectAccessible(page, 'recette');
  await page.getByRole('button', { name: 'Enregistrer la recette' }).click();
  await expect(
    page.getByRole('definition').filter({ hasText: /^860.F$/ }),
  ).toBeVisible();
});

test('the owner places the tables and sets the time', async ({ page }) => {
  await page.goto('/espace/salle/reglages');
  await page.getByText('Ajouter des tables').click();
  await page.getByLabel('Combien de tables ?').fill('2');
  await page.getByRole('button', { name: 'Ajouter les tables' }).click();
  await expect(page.getByRole('button', { name: /^Table 14 / })).toBeVisible();
  await expectAccessible(page, 'réglages de la salle');
  await page.getByRole('button', { name: /^Table 3 / }).click();
  await page.getByLabel('Numéro ou nom').fill('Terrasse');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Enregistrer', exact: true })
    .click();
  await page.getByRole('button', { name: 'Fermer' }).click();
  await expect(page.getByRole('button', { name: /^Terrasse/ })).toBeVisible();
  await page.getByText('Temps des plats').click();
  await page.getByLabel('Temps habituel d’un plat, en minutes').fill('0');
  await page.getByRole('button', { name: 'Enregistrer les temps' }).click();
  await expect(page.getByText('Entre 1 et 240 minutes').first()).toBeVisible();
});

test('nothing sticks out on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of [
    '/espace',
    '/espace/salle',
    '/espace/salle?vue=livraison',
    table(2),
    '/espace/salle/reglages',
    '/espace/cuisine',
    '/espace/commandes',
    meal(3),
    meal(13),
    `${meal(13)}/plats`,
    '/espace/carte',
    '/espace/carte/couts',
    `/espace/carte/${ID}500`,
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(wider, path).toBeLessThanOrEqual(0);
  }
});
