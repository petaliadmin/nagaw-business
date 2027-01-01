import { expect, test, type Page } from '@playwright/test';
import { expectAccessible } from '../support/a11y';
import { openCommerce, resetBackend, signInAs } from '../support/session';

// Commerce (ADR-085): the screens of the mock-up, over the rules of the
// common checkout, which have their own tests (cart, sales, orders).
test.beforeEach(async ({ context, baseURL }) => {
  await resetBackend();
  await signInAs(context, 'awa', baseURL!);
});
test.afterAll(resetBackend);

const products = (page: Page) =>
  page.getByRole('list', { name: 'Produits à vendre' });
const shown = (page: Page, name: RegExp | string) =>
  page.getByRole('button', { name }).filter({ visible: true });

test('the owner chooses Commerce, then comes back', async ({ page }) => {
  await page.goto('/espace/parametres?partie=application');
  await page.getByRole('radio', { name: /^Commerce/ }).check();
  await page.getByLabel(/^Ce que vous faites/).fill('Alimentation générale');
  const save = page
    .locator('form')
    .filter({ has: page.getByRole('radio', { name: /^Commerce/ }) })
    .getByRole('button', { name: 'Enregistrer' });
  await save.click();
  await expect(page.locator('[data-metier=commerce]')).toBeVisible();
  await page.goto('/espace');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Acme Dakar' }),
  ).toBeVisible();
  await expect(page.getByText('Alimentation générale')).toBeVisible();

  await page.goto('/espace/parametres?partie=application');
  await page.getByRole('radio', { name: /^Écrans d’avant/ }).check();
  await save.click();
  await expect(page.locator('[data-metier]')).toHaveCount(0);
});

test('every tool is one touch away, and leads somewhere', async ({ page }) => {
  await openCommerce();
  await page.goto('/espace');
  const tools = page.getByRole('navigation', { name: 'Outils', exact: true });
  await expect(tools.getByRole('link')).toHaveText([
    'Caisse',
    'Ventes',
    'Stock, 1 à racheter',
    'Clients',
    'Crédit, 1 à rappeler',
    'Achats',
    'Argent',
    'Vitrine',
    'Rapports',
  ]);
  const today = page.getByRole('list', { name: 'À faire aujourd’hui' });
  await expect(today).toContainText('Il reste 3 sacs');
  await expect(today).toContainText('Moussa Diop');
  await expectAccessible(page, 'accueil Commerce');
  await tools.getByRole('link', { name: /^Stock/ }).click();
  await expect(page).toHaveURL(/\/espace\/produits$/);
  await page
    .getByRole('link', { name: 'Tous les outils' })
    .filter({ visible: true })
    .click();
  await expect(tools).toBeVisible();
});

test('the search keeps what is typed while the page is still loading', async ({
  page,
}) => {
  await openCommerce();
  let release = () => {};
  const ready = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/_next/static/**/*.js*', async (route) => {
    await ready;
    await route.continue();
  });
  await page.goto('/espace', { waitUntil: 'commit' });
  await page
    .getByRole('searchbox', { name: /un outil, un produit/ })
    .fill('credit');
  release();
  await expect(
    page.getByRole('navigation', { name: 'Outils trouvés' }).getByRole('link'),
  ).toHaveText([/^Crédit/]);
});

test('the search finds a tool, a product and a customer', async ({ page }) => {
  await openCommerce();
  await page.goto('/espace');
  const field = page.getByRole('searchbox', { name: /un outil, un produit/ });
  await field.fill('credit');
  await expect(
    page.getByRole('navigation', { name: 'Outils trouvés' }).getByRole('link'),
  ).toHaveText([/^Crédit/]);
  await field.fill('riz');
  await field.press('Enter');
  await expect(
    page.getByRole('list', { name: 'Trouvé pour « riz »' }),
  ).toContainText('Reste 3 sacs');
  await field.fill('moussa');
  await field.press('Enter');
  await expect(
    page.getByRole('list', { name: 'Trouvé pour « moussa »' }),
  ).toContainText(/Doit 18.000.F/);
});

test('a sale from the products to the ticket', async ({ page, isMobile }) => {
  await openCommerce();
  await page.goto('/caisse');
  const tap = (name: RegExp) =>
    products(page).getByRole('button', { name }).click();
  await tap(/Riz/);
  await tap(/Riz/);
  await tap(/Huile/);
  await tap(/Savon/);
  await expectAccessible(page, 'caisse Commerce');
  if (isMobile) {
    await expect(page.getByText('4 articles dans le panier')).toBeVisible();
    await shown(page, /^Encaisser 7.800.F$/).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Paiement' }),
    ).toBeVisible();
  }
  await shown(page, /^10.000$/).click();
  await expect(page.getByText('Monnaie à rendre')).toBeVisible();
  await expect(page.getByText('Monnaie à rendre').locator('..')).toContainText(
    /2.200.F/,
  );
  await expectAccessible(page, 'paiement Commerce');
  await shown(page, isMobile ? 'Valider la vente' : /^Encaisser/).click();

  await expect(page.getByText(/Payé en espèces, 2.200.F rendus/)).toBeVisible();
  await expect(page.getByText(/Riz 5 kg : il reste 1 sac/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'WhatsApp Envoyer le ticket' }),
  ).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=.*Riz/);
  await expectAccessible(page, 'ticket Commerce');
  await shown(page, 'Nouvelle vente').click();
  await expect(products(page)).toBeVisible();
});

test('a credit asks for the customer, chosen in a sheet', async ({
  page,
  isMobile,
}) => {
  await openCommerce();
  await page.goto('/caisse');
  await products(page).getByRole('button', { name: /Huile/ }).click();
  if (isMobile) await shown(page, /^Encaisser/).click();
  await page.getByRole('button', { name: 'À crédit', exact: true }).click();
  const sell = shown(page, isMobile ? 'Valider la vente' : /^Encaisser/);
  await sell.click();
  await expect(page.getByText('Choisissez le client qui paiera')).toBeVisible();
  await shown(page, /Choisir$/).click();
  const sheet = page.getByRole('dialog', { name: 'Client' });
  await sheet
    .getByLabel('Client qui paiera plus tard')
    .selectOption('eeeeeeee-0000-4000-8000-000000000101');
  await sheet.getByRole('button', { name: 'C’est bon' }).click();
  await sell.click();
  await expect(page.getByText(/À crédit : Moussa Diop doit/)).toBeVisible();
});

test('the cart is changed in a sheet, and leaving asks first', async ({
  page,
  isMobile,
}) => {
  await openCommerce();
  await page.goto('/caisse');
  await products(page).getByRole('button', { name: /Huile/ }).click();
  await shown(
    page,
    isMobile ? /dans le panier.*Modifier/ : /1 × Huile/,
  ).click();
  const sheet = page.getByRole('dialog', { name: 'Votre panier' });
  await sheet.getByRole('button', { name: /^Un de plus/ }).click();
  await sheet.getByRole('button', { name: 'Fermer' }).click();
  await expect(shown(page, /^Encaisser 2.800.F$/)).toBeVisible();
  // The nine dots ask first: a cart would be lost.
  if (isMobile) await shown(page, 'Tous les outils').click();
  else await page.getByRole('link', { name: 'Tous les outils' }).click();
  const ask = page.getByRole('alertdialog', { name: 'Quitter la caisse ?' });
  await ask.getByRole('button', { name: 'Annuler' }).click();
  await expect(shown(page, /^Encaisser 2.800.F$/)).toBeVisible();
});

test('the stock shows what to buy again, and finds a product', async ({
  page,
}) => {
  await openCommerce();
  await page.goto('/espace/produits');
  const list = page.getByRole('list', { name: 'Produits', exact: true });
  await expect(list.getByRole('link')).toHaveCount(6);
  await expectAccessible(page, 'stock Commerce');
  const filters = page.getByRole('navigation', {
    name: 'Filtrer les produits',
  });
  await filters.getByRole('link', { name: 'À racheter' }).click();
  await expect(list.getByRole('link')).toHaveText([/Riz 5 kg.*Reste 3 sacs/]);
  // A second touch removes the filter.
  await filters.getByRole('link', { name: 'À racheter' }).click();
  await expect(list.getByRole('link')).toHaveCount(6);
  const field = page.getByRole('searchbox', { name: /par nom ou code-barres/ });
  await field.fill('savon');
  await field.press('Enter');
  await expect(list.getByRole('link')).toHaveText([/Savon.*20 pièces/]);
  await expect(
    page.getByRole('link', { name: 'Ajouter un produit', exact: true }),
  ).toHaveAttribute('href', '/espace/produits/nouveau');
});

test('the sales of the day, then of another one', async ({ page }) => {
  await openCommerce();
  await page.goto('/espace/ventes');
  await expect(
    page.getByRole('heading', { name: '1 vente aujourd’hui' }),
  ).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Liste des ventes' }),
  ).toContainText(/Moussa Diop.*À crédit.*18.000.F/);
  await expectAccessible(page, 'ventes Commerce');
  const days = page.getByRole('navigation', { name: 'Choisir le jour' });
  await days.getByRole('link', { name: 'Autre date' }).click();
  await page.getByLabel('Un jour').fill('2026-01-05');
  await page.getByRole('button', { name: 'Voir ce jour' }).click();
  await expect(
    page.getByRole('heading', { name: /^0 vente le 5 janvier/ }),
  ).toBeVisible();
  await expect(days.getByRole('link', { name: 'Autre date' })).toHaveAttribute(
    'aria-current',
    'true',
  );
});

test('who owes is reminded, and a customer is added', async ({ page }) => {
  await openCommerce();
  await page.goto('/espace/clients');
  await expect(page.getByText('1 client à rappeler')).toBeVisible();
  // The message keeps the whole amount, as a document does.
  await expect(
    page.getByRole('link', { name: 'Rappeler Moussa Diop sur WhatsApp' }),
  ).toHaveAttribute('href', /wa\.me\/221772223344\?text=.*CFA/);
  await expectAccessible(page, 'clients Commerce');
  await page.getByRole('button', { name: 'Ajouter un client' }).click();
  await expectAccessible(page, 'ajout de client Commerce');
  await page.getByRole('button', { name: 'Créer' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Nouveau client' }),
  ).toBeVisible();
});

test('the money of the shop, hidden from the counter', async ({ page }) => {
  await openCommerce();
  await page.goto('/espace/tresorerie');
  await expect(
    page.getByRole('heading', { name: 'Vous avez en tout' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Crédit des clients.*18.000.F/ }),
  ).toHaveAttribute('href', '/espace/clients?doivent=1');
  await expectAccessible(page, 'argent Commerce');
  await page.getByRole('button', { name: /^Masquer/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-masquer', '');
  await page
    .getByRole('navigation', { name: 'Actions sur l’argent' })
    .getByRole('link', { name: 'Déplacer' })
    .click();
  await expect(page).toHaveURL(/deplacer=1/);
});

test('a product: what is left, then goods received', async ({ page }) => {
  await openCommerce();
  await page.goto('/espace/produits');
  await page.getByRole('link', { name: /Riz 5 kg/ }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Riz 5 kg' }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Ce qui reste' }),
  ).toContainText('3 sacs');
  await expectAccessible(page, 'fiche produit Commerce');
  await page.getByRole('link', { name: 'J’ai reçu du stock' }).click();
  await expect(page).toHaveURL(/recu=1/);
  const receipt = page.locator('#recu');
  await receipt.getByLabel('Quantité reçue (sac)').fill('5');
  await receipt.getByRole('button', { name: 'Ajouter au stock' }).click();
  await expect(
    page.getByRole('region', { name: 'Ce qui reste' }),
  ).toContainText('8 sacs');
});

test('a customer pays back, on the credit book', async ({ page }) => {
  await openCommerce();
  await page.goto('/espace/clients');
  await page
    .getByRole('link', { name: /^MD Moussa|Moussa Diop.*Doit/ })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Moussa Diop' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Vous doit' })).toContainText(
    /18.000.F/,
  );
  await expectAccessible(page, 'fiche client Commerce');
  await page.getByRole('button', { name: 'Il a payé' }).click();
  const sheet = page.getByRole('dialog', { name: 'Moussa Diop a payé' });
  await sheet.getByLabel(/^Montant/).fill('8000');
  await expectAccessible(page, 'remboursement Commerce');
  await sheet.getByRole('button', { name: /^Enregistrer/ }).click();
  await expect(page.getByRole('region', { name: 'Vous doit' })).toContainText(
    /10.000.F/,
  );
  await expect(
    page.getByRole('list', { name: 'Historique du client' }),
  ).toContainText(/−8.000.F/);
});

test('a sale says what its ticket says', async ({ page }) => {
  await openCommerce();
  await page.goto('/espace/ventes');
  await page
    .getByRole('list', { name: 'Liste des ventes' })
    .getByRole('link')
    .first()
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: /^Ticket/ }),
  ).toBeVisible();
  await expect(
    page.getByText(/^À crédit : Moussa Diop doit 18.000.F/),
  ).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Articles vendus' }),
  ).toContainText(/6 × Riz 5 kg/);
  // The paper keeps the whole amount, and is for the printer only.
  await expect(page.getByText(/F.CFA/).first()).toBeHidden();
  await expect(
    page.getByRole('link', { name: 'Nouvelle vente' }),
  ).toHaveAttribute('href', '/caisse');
  await expectAccessible(page, 'fiche vente Commerce');
  await page.getByText('Annuler cette vente', { exact: true }).click();
  await page.getByLabel('Pourquoi annuler cette vente ?').fill('Erreur');
  await page.getByRole('button', { name: 'Annuler la vente' }).click();
  await expect(page.getByText(/annulée/i).first()).toBeVisible();
});

for (const [path, name] of [
  ['/espace/produits/nouveau', 'nouveau produit'],
  ['/espace/produits/fournisseurs', 'achats'],
  ['/espace/tresorerie/depenses', 'dépenses'],
  ['/espace/tresorerie/depenses/nouvelle', 'nouvelle dépense'],
  ['/espace/tresorerie/cloture', 'clôture'],
  ['/espace/statistiques', 'rapports'],
  ['/espace/vitrine', 'vitrine'],
] as const)
  test(`the common page « ${name} » wears the trade`, async ({ page }) => {
    await openCommerce();
    await page.goto(path);
    await expect(page.locator('[data-metier=commerce]')).toBeVisible();
    await expect(page.locator('#contenu')).not.toContainText(
      'Une erreur est survenue',
    );
    await expectAccessible(page, `${name} Commerce`);
    // Nothing wider than the phone.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
