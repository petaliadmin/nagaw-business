import { expect, test } from '@playwright/test';
import { expectAccessible } from '../support/a11y';
import { resetBackend, signInAs } from '../support/session';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await resetBackend();
});

test('the sign-in page shows the announcements in the violet panel, on a computer', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(100_000);
  const panel = page.getByRole('region', { name: 'Annonces Nagaw' });
  if (isMobile) {
    // On a phone, only the sign-in: nothing to wait for or download.
    await page.goto('/connexion');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Votre numéro' }),
    ).toBeVisible();
    await expect(panel).toBeHidden();
    return;
  }
  // The page kept from the build (before the API ran) is served once more
  // while the minute-long cache refreshes (ADR-081): the next one has them.
  await expect(async () => {
    await page.goto('/connexion');
    await expect(panel).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 75_000 });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Encaissez par Wave sans frais');
  // In place of the Nagaw presentation.
  await expect(
    page.getByText('Votre boutique dans votre téléphone.'),
  ).toHaveCount(0);
  const link = panel.getByRole('link', { name: /Voir l’offre/ });
  await expect(link).toHaveAttribute('href', 'https://example.com/wave');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer sponsored');
  const image = panel.locator('img');
  await expect(image).toHaveAttribute(
    'src',
    /^\/annonces\/a1b2c3d4-0000-4000-8000-000000000081\?v=0123456789abcdef$/,
  );
  // The image comes from the site itself, not from elsewhere.
  const response = await page.request.get((await image.getAttribute('src'))!);
  expect(response.headers()['content-type']).toBe('image/png');

  // The second one, by its button; the form stays usable alongside.
  await panel
    .getByRole('button', { name: 'Annonce 2 : Imprimez vos étiquettes' })
    .click();
  await expect(panel).toContainText('Imprimez vos étiquettes');
  await expect(
    panel.getByRole('button', { name: 'Annonce 2 : Imprimez vos étiquettes' }),
  ).toHaveAttribute('aria-current', 'true');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Votre numéro' }),
  ).toBeVisible();
  await expectAccessible(page, 'connexion avec annonces');
});

test('the platform adds and archives an announcement', async ({
  page,
  context,
  baseURL,
}) => {
  await signInAs(context, 'binta', baseURL!);
  await page.goto('/admin/annonces');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Annonces de connexion' }),
  ).toBeVisible();
  const list = page.getByRole('list', { name: 'Liste des annonces' });
  await expect(list).toContainText('Encaissez par Wave sans frais');
  await expect(list).toContainText('Affichée');
  await expectAccessible(page, 'annonces');

  await page.getByText('Nouvelle annonce').click();
  await page.getByLabel('Titre').first().fill('Formation gratuite samedi');
  await page.getByRole('button', { name: 'Ajouter l’annonce' }).click();
  await expect(page.getByText(/Annonce ajoutée/)).toBeVisible();
  await expect(list).toContainText('Formation gratuite samedi');

  await list.getByText('Modifier « Formation gratuite samedi »').click();
  await page
    .getByRole('button', {
      name: 'Archiver l’annonce : Formation gratuite samedi',
    })
    .click();
  await page
    .getByRole('alertdialog', {
      name: 'Archiver « Formation gratuite samedi » ?',
    })
    .getByRole('button', { name: 'Archiver' })
    .click();
  await expect(list).not.toContainText('Formation gratuite samedi');
});
