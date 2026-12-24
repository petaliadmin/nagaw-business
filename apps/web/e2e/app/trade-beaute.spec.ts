import { expect, test } from '@playwright/test';
import { expectAccessible } from '../support/a11y';
import { openBeaute, resetBackend, signInAs } from '../support/session';

// Beauté (ADR-089): the appointments of a salon, over the ordinary orders,
// which have their own tests (orders).
test.beforeEach(async ({ context, baseURL }) => {
  await resetBackend();
  await openBeaute(context, baseURL!);
  await signInAs(context, 'awa', baseURL!);
});
test.afterAll(resetBackend);

const day = (shift: number) =>
  new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10);
const KHADY = '/espace/commandes/dddddddd-0000-4000-8000-000000000400';
const FATOU = '/espace/commandes/dddddddd-0000-4000-8000-000000000401';

test('the salon opens on its tools and who comes now', async ({ page }) => {
  await page.goto('/espace');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Salon Bineta' }),
  ).toBeVisible();
  const tools = page.getByRole('navigation', { name: 'Outils', exact: true });
  await expect(tools.getByRole('link')).toHaveCount(9);
  await expect(
    tools.getByRole('link', { name: /^Agenda.*5.*aujourd’hui/ }),
  ).toBeVisible();
  const today = page.getByRole('list', { name: 'À faire aujourd’hui' });
  await expect(today).toContainText(/Khady Diouf.*avec Awa.*11 h/);
  await expect(today).toContainText('3 clientes à rappeler');
  await expectAccessible(page, 'accueil Beauté');
});

test('the agenda shows the day by person, then the week', async ({ page }) => {
  await page.goto('/espace/commandes');
  await expect(page.getByRole('list', { name: 'Awa' })).toContainText(
    /Fatou Gueye.*Khady Diouf/,
  );
  await expect(page.getByRole('list', { name: 'Bineta' })).toContainText(
    /Mariama Ba.*Ndèye Sow.*Rama Fall/,
  );
  await expectAccessible(page, 'agenda du jour');
  await page.getByRole('link', { name: 'Jour d’après' }).click();
  const awa = page.getByRole('list', { name: 'Awa' });
  await expect(
    awa.getByRole('link', { name: /Libre.*9 h.*1 heure/ }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Par coiffeuse' }).click();
  await page.getByRole('link', { name: 'Bineta', exact: true }).click();
  await expect(page.getByText('Rama Fall').first()).toBeVisible();
  await expect(page.getByText('Fatou Gueye')).toHaveCount(0);
  await page.getByRole('link', { name: 'Semaine', exact: true }).click();
  await expect(page.getByText('Fatou Gueye').first()).toBeVisible();
  await expectAccessible(page, 'agenda de la semaine');
});

test('a free time becomes an appointment, never twice the same hour', async ({
  page,
}) => {
  await page.goto(`/espace/commandes?jour=${day(1)}`);
  await page
    .getByRole('list', { name: 'Bineta' })
    .getByRole('link', { name: /Libre.*9 h/ })
    .click();
  const next = page.getByRole('button', { name: 'Continuer' });
  await next.click();
  await expect(page.getByText('Choisissez une cliente.')).toBeVisible();
  await page
    .getByLabel('Cliente', { exact: true })
    .selectOption({ label: 'Mariama Ba, 77 333 44 02' });
  await next.click();
  await page.getByRole('button', { name: 'Coloration', exact: true }).click();
  await page.getByRole('button', { name: /Choisir une teinte/ }).click();
  await page.getByRole('radio', { name: 'Cuivre' }).check({ force: true });
  await page.getByLabel('Prix de Coloration').fill('');
  await next.click();
  await expect(
    page.getByText('Tapez le prix de « Coloration ».'),
  ).toBeVisible();
  await page.getByLabel('Prix de Coloration').fill('12000');
  await expectAccessible(page, 'prestations du rendez-vous');
  await next.click();
  // Bineta is taken from 15 h to 17 h that day.
  await expect(
    page.getByRole('button', { name: /^14 h ?, pris$/ }),
  ).toBeDisabled();
  await expect(page.getByText('De 9 h à 11 h, avec Bineta.')).toBeVisible();
  await page.getByRole('button', { name: '13 h', exact: true }).click();
  await expect(page.getByText('De 13 h à 15 h, avec Bineta.')).toBeVisible();
  await expectAccessible(page, 'heure du rendez-vous');
  await next.click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mariama Ba' }),
  ).toBeVisible();
  await expect(
    page.getByText('13 h à 15 h, avec Bineta', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/teinte cuivre/)).toBeVisible();
});

test('from the chair to the share of Awa and the next visit', async ({
  page,
}) => {
  await page.goto(KHADY);
  await expect(
    page.getByText('11 h à 14 h, avec Awa', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: '8 visites' })).toBeVisible();
  await expect(page.getByText(/préfère peu serré/)).toBeVisible();
  await expectAccessible(page, 'rendez-vous');
  // She also takes a bottle of oil.
  await page.getByText('Changer les prestations').click();
  await page.getByRole('button', { name: 'Huile de coco 250 ml' }).click();
  await page
    .getByRole('button', { name: 'Enregistrer les prestations' })
    .click();
  await page.getByRole('button', { name: /Encaisser 23.000.F/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Encaisser' });
  await sheet.getByRole('button', { name: 'Encaisser' }).click();
  await expect(page.getByText(/Rendez-vous payé : 23.000.F/)).toBeVisible();
  const share = page.getByRole('region', { name: 'Partage' });
  await expect(share).toContainText(/Commission de Awa.*20.000.F.*6.000.F/);
  await expect(share).toContainText(/Pour le salon.*17.000.F/);
  await expect(page.getByText(/Awa est libre/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Proposer ce créneau' }),
  ).toHaveAttribute('href', /wa\.me\/221773334400.*avec%20Awa/);
  await expectAccessible(page, 'rendez-vous payé');
  await page.goto('/espace/coiffeuses');
  await expect(
    page.getByRole('list', { name: 'Parts de l’équipe' }),
  ).toContainText(/Awa.*1 rendez-vous.*6.000.F/);
});

test('she arrives, then moves to someone who is free', async ({ page }) => {
  await page.goto(FATOU);
  await expect(
    page.getByRole('link', { name: /Envoyer le rendez-vous/ }),
  ).toHaveAttribute('href', /wa\.me/);
  await page.getByRole('button', { name: 'Elle est arrivée' }).click();
  const steps = page.getByRole('list', { name: 'Étapes du rendez-vous' });
  await expect(steps.getByText('Arrivée')).toHaveAttribute(
    'aria-current',
    'step',
  );
  await page.getByText('Déplacer le rendez-vous').first().click();
  await page.getByLabel('Jour').fill(day(1));
  await page.getByRole('button', { name: 'Bineta', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /^15 h ?, pris$/ }),
  ).toBeDisabled();
  await page.getByRole('button', { name: '11 h', exact: true }).click();
  await page.getByRole('button', { name: 'Déplacer le rendez-vous' }).click();
  await expect(
    page.getByText('11 h à 12 h 30, avec Bineta', { exact: true }),
  ).toBeVisible();
});

test('who to bring back, the cards, the team', async ({ page }) => {
  await page.goto('/espace/rappels');
  await expect(
    page.getByRole('link', { name: 'Écrire à Aïda Niang sur WhatsApp' }),
  ).toHaveAttribute('href', /wa\.me\/22177333440/);
  await expect(page.getByText('Sans tél.')).toBeVisible();
  await expect(page.getByText('Attendues demain')).toBeVisible();
  await expectAccessible(page, 'rappels');

  await page.goto('/espace/fidelite');
  await expect(
    page.getByRole('list', { name: 'Cartes' }).getByRole('listitem').first(),
  ).toContainText(/Ndèye Sow.*Carte pleine : Un soin offert/);
  await expectAccessible(page, 'fidélité');
  await page.getByText('Régler la carte').click();
  await page.getByLabel('Visites pour remplir la carte').fill('1');
  await page.getByRole('button', { name: 'Enregistrer la carte' }).click();
  await expect(page.getByText('2 visites au moins')).toBeVisible();

  await page.goto('/espace/coiffeuses');
  await page.getByText('Ajouter quelqu’un').click();
  await page.locator('#nom-nouvelle').fill('Awa');
  await page.getByRole('button', { name: 'Ajouter à l’équipe' }).click();
  await expect(page.getByText(/porte déjà ce prénom/)).toBeVisible();
  await page.locator('#nom-nouvelle').fill('Coumba');
  await page.locator('#part-nouvelle').fill('12,5');
  await page.getByRole('button', { name: 'Ajouter à l’équipe' }).click();
  await expect(page.getByText('Coumba, 12,5 %')).toBeVisible();
  await expectAccessible(page, 'équipe du salon');
});

test('a seller sees the names, not the shares', async ({
  page,
  context,
  baseURL,
}) => {
  await signInAs(context, 'moussa', baseURL!);
  await page.goto('/espace/coiffeuses');
  await expect(page.getByRole('list', { name: 'Équipe' })).toContainText('Awa');
  await expect(page.getByText('Parts à verser')).toHaveCount(0);
  await expect(page.getByText('Ajouter quelqu’un')).toHaveCount(0);
});

test('a service says how long it takes', async ({ page }) => {
  await page.goto(
    '/espace/produits/dddddddd-0000-4000-8000-000000000300/modifier',
  );
  await expect(page.getByLabel('Durée')).toHaveValue('120');
  await page.getByLabel('Durée').selectOption('180');
  await page.getByRole('button', { name: /^Enregistrer/ }).click();
  await page.goto(
    '/espace/produits/dddddddd-0000-4000-8000-000000000300/modifier',
  );
  await expect(page.getByLabel('Durée')).toHaveValue('180');
});

test('nothing sticks out on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of [
    '/espace',
    '/espace/commandes',
    '/espace/commandes?vue=semaine',
    KHADY,
    '/espace/commandes/nouvelle',
    '/espace/rappels',
    '/espace/fidelite',
    '/espace/coiffeuses',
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
