import { expect, test, type Page } from '@playwright/test';
import { resetBackend } from '../support/session';

test.beforeAll(async () => {
  await resetBackend();
});

/** The code, key by key on the pad (ADR-076); sent at the fourth digit. */
async function tapCode(page: Page, code: string) {
  const pad = page.getByRole('group', { name: 'Code secret (4 chiffres)' });
  for (const digit of code) {
    await pad.getByRole('button', { name: digit, exact: true }).click();
  }
}

/** A new device: the number alone, « Continuer », then the code. */
async function signInWithNumber(page: Page, number: string, code: string) {
  await page.goto('/connexion');
  await page.getByLabel('Numéro de téléphone').fill(number);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await tapCode(page, code);
}

// Binta's account in the fake backend: +221 77 000 00 03, code 2580.
test('signs in with a phone number and a secret code (ADR-058, ADR-076)', async ({
  page,
}) => {
  await page.goto('/connexion');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Votre numéro' }),
  ).toBeVisible();
  // No number yet: nothing to go on with.
  await expect(page.getByRole('button', { name: 'Continuer' })).toBeDisabled();

  await signInWithNumber(page, '77 000 00 03', '1357');
  const main = page.getByRole('main');
  await expect(main).toContainText('Numéro ou code secret incorrect.');
  // The number stays: only the code needs typing again.
  await expect(main).toContainText('+221 77 ••• •• 03');
  await expect(
    page
      .getByRole('group', { name: 'Code secret (4 chiffres)' })
      .getByRole('status'),
  ).toHaveText('0 chiffre(s) sur 4');

  await tapCode(page, '2580');
  await expect(page).toHaveURL(/\/espace/);
});

test('a number already signed in on this device only asks for the code (ADR-059)', async ({
  page,
  context,
}) => {
  await signInWithNumber(page, '77 000 00 03', '2580');
  await expect(page).toHaveURL(/\/espace/);

  // The session ends; the device keeps the number, half hidden.
  await context.clearCookies({ name: /^sb-/ });
  await page.goto('/connexion');
  const main = page.getByRole('main');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Bon retour' }),
  ).toBeVisible();
  await expect(main).toContainText('+221 77 ••• •• 03');
  await expect(page.getByLabel('Numéro de téléphone')).toHaveCount(0);

  const pad = page.getByRole('group', { name: 'Code secret (4 chiffres)' });
  // A wrong code is sent at the fourth digit, then cleared.
  await tapCode(page, '1357');
  await expect(main).toContainText('Numéro ou code secret incorrect.');
  await expect(pad.getByRole('status')).toHaveText('0 chiffre(s) sur 4');

  // A computer keyboard types too.
  await page.keyboard.type('9');
  await pad.getByRole('button', { name: 'Effacer un chiffre' }).click();
  await page.keyboard.type('2580');
  await expect(page).toHaveURL(/\/espace/);
});

test('« Autre numéro » brings back the number step', async ({
  page,
  context,
}) => {
  await signInWithNumber(page, '77 000 00 03', '2580');
  await expect(page).toHaveURL(/\/espace/);

  await context.clearCookies({ name: /^sb-/ });
  await page.goto('/connexion');
  await page.getByRole('button', { name: 'Autre numéro' }).click();
  await expect(page.getByLabel('Numéro de téléphone')).toHaveValue('');
  await page.reload();
  await expect(page.getByLabel('Numéro de téléphone')).toBeVisible();
});
