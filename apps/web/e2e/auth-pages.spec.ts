import { expect, test } from '@playwright/test';

test('home page links to sign-up and sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Votre boutique dans votre téléphone. Simple comme envoyer un message.',
    }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Créer ma boutique' }).first().click();
  await expect(page).toHaveURL(/\/inscription$/);
  await expect(
    page.getByRole('heading', { name: 'Créer un compte' }),
  ).toBeVisible();
});

test('home page keeps a WhatsApp button to the team in view', async ({
  page,
}) => {
  await page.goto('/');
  const whatsapp = page.getByRole('link', {
    name: 'Nous écrire sur WhatsApp (nouvelle fenêtre)',
  });
  await expect(whatsapp).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/221769055852\?text=/,
  );
  await expect(whatsapp).toHaveAttribute('target', '_blank');
  // Still there at the bottom of the page: it floats, over no footer link.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(whatsapp).toBeInViewport();
  const box = await whatsapp.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  const covered = await page
    .getByRole('contentinfo')
    .getByRole('link')
    .evaluateAll((links) =>
      links
        .filter((link) => {
          const r = link.getBoundingClientRect();
          const hit = document.elementFromPoint(
            r.left + r.width / 2,
            r.top + r.height / 2,
          );
          return !hit || !link.contains(hit);
        })
        .map((link) => link.textContent),
    );
  expect(covered).toEqual([]);
});

test('sign-up asks for a phone number and a secret code, checked on the server', async ({
  page,
}) => {
  await page.goto('/inscription');
  await expect(page.getByLabel('Pays')).toHaveValue('SN');
  await expect(page.getByLabel('Pays')).toContainText('Sénégal (+221)');
  await page.getByLabel('Numéro de téléphone').fill('77 12');
  await page.getByLabel('Choisissez un code secret (4 chiffres)').fill('4826');
  await page.getByLabel('Retapez le code secret').fill('4826');
  await page.getByRole('button', { name: 'Créer mon compte' }).click();

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Vérifiez les champs indiqués.',
  );
  await expect(
    page.getByText('Numéro de téléphone invalide pour ce pays'),
  ).toBeVisible();
  await expect(page.getByLabel('Numéro de téléphone')).toHaveAttribute(
    'aria-invalid',
    'true',
  );

  await page.getByLabel('Numéro de téléphone').fill('77 123 45 67');
  await page.getByLabel('Choisissez un code secret (4 chiffres)').fill('1234');
  await page.getByLabel('Retapez le code secret').fill('1234');
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(
    page.getByText(
      'Ce code est trop facile à deviner. Choisissez-en un autre.',
    ),
  ).toBeVisible();
});

test('a valid sign-up says plainly that authentication is not configured', async ({
  page,
}) => {
  await page.goto('/inscription');
  await page.getByLabel('Numéro de téléphone').fill('77 123 45 67');
  await page.getByLabel('Choisissez un code secret (4 chiffres)').fill('4826');
  await page.getByLabel('Retapez le code secret').fill('4826');
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'L’authentification n’est pas encore configurée sur cet environnement.',
  );
});

test('sign-in uses the phone number; a forgotten code goes through the team', async ({
  page,
}) => {
  await page.goto('/connexion');
  await expect(page.getByLabel('Pays')).toHaveValue('SN');
  // The number first, then the code on the pad (ADR-076).
  await page.getByLabel('Numéro de téléphone').fill('77 000 00 03');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await expect(
    page
      .getByRole('group', { name: 'Code secret (4 chiffres)' })
      .getByRole('button', { name: '1', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Code secret oublié ?' }).click();
  await expect(
    page.getByRole('heading', { name: 'Code secret oublié' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Appeler le +221 76 905 58 52' }),
  ).toHaveAttribute('href', 'tel:+221769055852');
});

test('an older account still signs in with its e-mail and can reset its password', async ({
  page,
}) => {
  // No more link on the sign-in page (ADR-064): the team gives the address.
  await page.goto('/connexion');
  await expect(page.getByText(/ancien compte/i)).toHaveCount(0);
  await page.goto('/connexion/email');
  await expect(
    page.getByRole('heading', { name: 'Ancien compte' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await expect(
    page.getByRole('heading', { name: 'Mot de passe oublié' }),
  ).toBeVisible();
  await page.getByLabel('Adresse e-mail').fill('invalide');
  await page.getByRole('button', { name: 'Recevoir un lien' }).click();
  await expect(page.getByText('Adresse e-mail invalide')).toBeVisible();
});

test('workspace states that authentication is not configured', async ({
  page,
}) => {
  await page.goto('/espace');
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'L’authentification n’est pas encore configurée sur cet environnement.',
  );
});

test('auth callback without a code lands on the invalid-link page', async ({
  page,
}) => {
  await page.goto('/auth/callback?next=https://evil.example');
  await expect(page).toHaveURL(/\/lien-invalide$/);
  await expect(
    page.getByRole('heading', { name: 'Ce lien n’a pas pu ouvrir de session' }),
  ).toBeVisible();
});
