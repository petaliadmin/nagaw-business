import { expect, test } from '@playwright/test';
import { expectAccessible } from '../support/a11y';
import { openSchool, resetBackend, signInAs } from '../support/session';

// École (ADR-093): the year in squares, the brothers and sisters on one
// receipt, the roll call. The receipt is an ordinary sale, tested elsewhere.
test.beforeEach(async ({ context, baseURL }) => {
  await resetBackend();
  await openSchool();
  await signInAs(context, 'awa', baseURL!);
});
test.afterAll(resetBackend);

const ID = 'dddddddd-0000-4000-8000-000000000';
const NDIAYE = `/espace/familles/${ID}901`;
const CP = `/espace/classes/${ID}102`;

test('the shop opens on its tools and what cannot wait', async ({ page }) => {
  await page.goto('/espace');
  await expect(
    page.getByRole('heading', { level: 1, name: 'École Les Manguiers' }),
  ).toBeVisible();
  const tools = page.getByRole('navigation', { name: 'Outils', exact: true });
  await expect(tools.getByRole('link')).toHaveCount(9);
  await expect(
    tools.getByRole('link', { name: /^Mensualités.*6.*en retard/ }),
  ).toBeVisible();
  await expect(
    tools.getByRole('link', { name: /^Inscriptions.*1.*à valider/ }),
  ).toBeVisible();
  const today = page.getByRole('list', { name: 'À faire aujourd’hui' });
  await expect(today).toContainText(
    /Famille Ndiaye.*3 enfants, décembre.*45.000.F.*En retard/,
  );
  await expect(today).toContainText(/Awa Fall.*Inscription en CP.*À valider/);
  await expectAccessible(page, 'accueil École');
});

test('a family pays in two times, on one receipt', async ({ page }) => {
  await page.goto('/espace/familles?vue=encaisser');
  await expect(
    page.getByRole('list', { name: 'À encaisser' }).getByRole('listitem'),
  ).toHaveCount(6);
  await expectAccessible(page, 'à encaisser');
  await page.goto(NDIAYE);
  await expect(
    page.getByText('Un seul solde pour les 3 enfants'),
  ).toBeVisible();
  const months = page.getByRole('list', { name: 'Année' });
  await expect(months.getByRole('listitem')).toHaveCount(9);
  await expect(
    months.getByRole('link', { name: /^décembre, en retard/ }),
  ).toBeVisible();
  await expectAccessible(page, 'famille');

  await page.getByRole('link', { name: 'Encaisser', exact: true }).click();
  const children = page.getByRole('group', { name: 'Pour quels enfants ?' });
  await expect(children.getByRole('button')).toHaveCount(3);
  // One child less, then all of them again.
  await children.getByRole('button', { name: /^Awa/ }).click();
  await expect(
    page.getByRole('button', { name: /^Recevoir 30.000.F$/ }),
  ).toBeVisible();
  await children.getByRole('button', { name: /^Awa/ }).click();
  await page.getByRole('button', { name: 'En 2 fois' }).click();
  await expect(page.getByLabel('Le reste, quel jour ?')).toHaveValue(
    '2027-01-05',
  );
  await expect(page.getByRole('region', { name: 'Le reçu' })).toContainText(
    /Reste 20.000.F, le 5 janvier/,
  );
  await expectAccessible(page, 'encaisser la fratrie');
  await page.getByRole('button', { name: /^Recevoir 25.000.F$/ }).click();

  await page.waitForURL(/\/espace\/ventes\//);
  await expect(
    page.getByText('Mensualité de décembre, Fatou (CM1)').first(),
  ).toBeVisible();

  await page.goto(NDIAYE);
  await expect(
    page.getByText(/^20.000.F prévus le 5 janvier\.$/),
  ).toBeVisible();
  // They gave a day: nobody reminds them.
  await page.goto('/espace/messages');
  await expect(
    page.getByRole('list', { name: 'À rappeler' }).getByRole('listitem'),
  ).toHaveCount(5);
});

test('a month touched is paid until then', async ({ page }) => {
  await page.goto(NDIAYE);
  await page.getByRole('link', { name: /^janvier, à venir/ }).click();
  await expect(page.getByText('Famille Ndiaye, jusqu’à janvier')).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Recevoir 90.000.F$/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Autre' }).click();
  const typed = page.getByLabel('Combien donne la famille ?');
  await typed.fill('999 000');
  await expect(
    page.getByText(/C’est plus que ce qui reste à payer/),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Recevoir/ })).toBeDisabled();
  await typed.fill('90 000');
  await page.getByRole('button', { name: /^Recevoir 90.000.F$/ }).click();
  await page.waitForURL(/\/espace\/ventes\//);
  await page.goto(NDIAYE);
  await expect(page.getByText('À jour', { exact: true })).toBeVisible();
  await page.getByText('Reçus', { exact: true }).last().click();
  await expect(page.getByText('Reçu 1', { exact: true })).toBeVisible();
});

test('the roll call: only the absent are touched', async ({ page }) => {
  await page.goto('/espace/classes');
  await expect(page.getByText('52 sur 60')).toBeVisible();
  await expect(page.getByText('élèves à jour, 8 en retard')).toBeVisible();
  await expectAccessible(page, 'classes');
  await page.getByRole('link', { name: 'Maternelle', exact: true }).click();
  await expect(
    page.getByRole('list', { name: 'Classes' }).getByRole('listitem'),
  ).toHaveCount(1);

  await page.goto(CP);
  await expect(page.getByText('16 sur 16')).toBeVisible();
  await page.getByRole('button', { name: 'Awa Ndiaye, absent' }).click();
  await page.getByRole('button', { name: 'Demba Kane, absent' }).click();
  await expect(page.getByText('14 sur 16')).toBeVisible();
  await expectAccessible(page, 'appel');
  await page.getByRole('button', { name: 'Enregistrer l’appel' }).click();
  await expect(
    page.getByRole('heading', { name: 'Prévenir 2 familles' }),
  ).toBeVisible();
  const write = page.getByRole('link', {
    name: 'Écrire à Mariama Ndiaye sur WhatsApp',
  });
  expect(decodeURIComponent((await write.getAttribute('href'))!)).toContain(
    'Awa (CP) n’est pas en classe aujourd’hui',
  );
  await expect(
    page.getByRole('button', { name: 'Appel enregistré' }),
  ).toBeDisabled();
  await expectAccessible(page, 'appel fait');
  // Late, not absent.
  await page.getByRole('button', { name: 'Demba Kane, absent' }).click();
  await page.getByRole('button', { name: 'Enregistrer l’appel' }).click();
  await expect(
    page.getByRole('heading', { name: 'Prévenir 1 famille' }),
  ).toBeVisible();
});

test('a child is registered, another is validated', async ({ page }) => {
  await page.goto('/espace/inscriptions');
  await expectAccessible(page, 'inscriptions');
  await page
    .getByRole('button', { name: 'Valider l’inscription de Awa Fall' })
    .click();
  await expect(page.getByRole('heading', { name: 'À valider' })).toHaveCount(0);

  // The child of last year: only the class is asked.
  await page.getByRole('link', { name: /Seynabou Sène.*Réinscrire/ }).click();
  await page.waitForLoadState('networkidle');
  await expect(page.getByLabel('Prénom de l’enfant')).toHaveCount(0);
  await page.getByLabel('Classe', { exact: true }).selectOption({ index: 3 });
  await page.getByRole('button', { name: 'Inscrire l’élève' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Famille Sène' }),
  ).toBeVisible();

  await page.goto('/espace/inscriptions/nouvelle');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Inscrire l’élève' }).click();
  await expect(page.getByText('Donnez le prénom')).toBeVisible();
  await page.getByLabel('Le parent qui paie').selectOption('nouveau');
  await page.getByLabel('Son nom').fill('Abdou Lo');
  await page.getByLabel('Prénom de l’enfant').fill('Rama');
  await page.getByLabel('Nom de l’enfant', { exact: true }).fill('Lo');
  await page.getByLabel('Classe', { exact: true }).selectOption({ index: 1 });
  await expect(page.getByLabel('Mensualité pour cet enfant')).toHaveValue(
    '15000',
  );
  // A price agreed with the family.
  await page.getByLabel('Mensualité pour cet enfant').fill('12 000');
  await expectAccessible(page, 'inscription');
  await page.getByRole('button', { name: 'Inscrire l’élève' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Famille Lo' }),
  ).toBeVisible();
  await expect(page.getByText(/^22.000.F$/).first()).toBeVisible();

  // She leaves in March: April is not asked.
  await page.getByRole('button', { name: /Rama/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Rama Lo' });
  await sheet.getByLabel('Dernier mois à payer').selectOption('2027-03');
  await expectAccessible(page, 'fiche de l’élève');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('CI, jusqu’à mars')).toBeVisible();
});

test('the families that are late are written to once', async ({ page }) => {
  await page.goto('/espace/messages');
  const list = page.getByRole('list', { name: 'À rappeler' });
  await expect(list.getByRole('listitem').first()).toContainText(
    'Famille Ndiaye',
  );
  await expect(list.getByText('Sans tél.')).toHaveCount(1);
  await expectAccessible(page, 'messages');
  const write = page.getByRole('link', {
    name: 'Écrire à Mariama Ndiaye sur WhatsApp',
  });
  const href = decodeURIComponent((await write.getAttribute('href'))!);
  expect(href).toMatch(/^https:\/\/wa\.me\/221771234567/);
  expect(href).toMatch(/45.000.F à payer pour la scolarité de Fatou, Ibrahima/);
  // WhatsApp does not open in a test: only the click is looked at.
  await write.evaluate((link) =>
    link.addEventListener('click', (event) => event.preventDefault()),
  );
  await page.waitForLoadState('networkidle');
  await write.click();
  await expect(list.getByRole('listitem').last()).toContainText(
    /Famille Ndiaye.*Rappelée aujourd’hui/,
  );
});

test('the owner adds a class and sets the year', async ({ page }) => {
  await page.goto('/espace/classes');
  await page.getByText('Ajouter une classe').click();
  await page.getByLabel('Nom de la classe').fill('CM2');
  await page.getByLabel('Mensualité').fill('17 500');
  await page.getByRole('button', { name: 'Ajouter la classe' }).click();
  await expect(page.getByText(/porte déjà ce nom/).first()).toBeVisible();
  await page.getByLabel('Nom de la classe').fill('6e');
  await page.getByLabel('Mensualité').fill('17 500');
  await page.getByLabel('Niveau', { exact: true }).selectOption('middle');
  await page.getByRole('button', { name: 'Ajouter la classe' }).click();
  await expect(page.getByRole('link', { name: /^6e/ })).toBeVisible();
  await page.getByText('Année 2026-2027').click();
  await page.getByLabel('À payer avant le…').fill('10');
  await page.getByRole('button', { name: 'Enregistrer l’année' }).click();
  await expect(page.getByText('Année enregistrée.')).toBeVisible();
  await expectAccessible(page, 'réglages de l’école');
  await page.getByRole('link', { name: /^6e/ }).click();
  await page.getByText('Modifier la classe').click();
  await page.getByRole('button', { name: 'Retirer cette classe' }).click();
  await page.waitForURL(/\/espace\/classes$/);
  await expect(page.getByRole('link', { name: /^6e/ })).toHaveCount(0);
});

test('a child is found by the first name', async ({ page }) => {
  await page.goto('/espace?q=ibrahima');
  await page.getByRole('link', { name: /Famille Ndiaye/ }).click();
  await expect(page).toHaveURL(new RegExp(NDIAYE));
  await page.goto('/espace/familles?q=personne');
  await expect(page.getByText(/^Personne pour « personne »/)).toBeVisible();
});

test('nothing sticks out on a very small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of [
    '/espace',
    '/espace/familles',
    NDIAYE,
    `${NDIAYE}/encaisser`,
    '/espace/classes',
    CP,
    '/espace/inscriptions',
    '/espace/inscriptions/nouvelle',
    '/espace/messages',
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(wider, path).toBeLessThanOrEqual(0);
  }
});
