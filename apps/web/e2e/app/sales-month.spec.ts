import { expect, test } from '@playwright/test';
import { resetBackend, signInAs } from '../support/session';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await resetBackend();
});
test.afterAll(async () => {
  await resetBackend();
});

interface Shared {
  name: string;
  type: string;
  head: string;
  body: string;
}

/** This month in the shop's time zone, `AAAA-MM`. */
const thisMonth = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dakar' })
    .format(new Date())
    .slice(0, 7);

/**
 * The sales of a month and its report (ADR-082): the share sheet is the
 * phone's, replaced here by a stand-in that records what it is given, as
 * WhatsApp or the e-mail would receive it.
 */
test('the owner sees the sales of a month and sends its report as a PDF', async ({
  page,
  context,
  baseURL,
}) => {
  await context.addInitScript(() => {
    const shared: unknown[] = [];
    Object.assign(window, { __shared: shared });
    navigator.canShare = (data) => Boolean(data?.files?.length);
    navigator.share = async (data) => {
      const file = data!.files![0]!;
      const text = new TextDecoder('latin1').decode(await file.arrayBuffer());
      shared.push({
        name: file.name,
        type: file.type,
        head: text.slice(0, 5),
        body: text,
      });
    };
  });
  await signInAs(context, 'awa', baseURL!);
  await page.goto('/espace/ventes');
  await page
    .getByRole('navigation', { name: 'Choisir le jour' })
    .getByRole('link', { name: 'Ce mois' })
    .click();
  const month = thisMonth();
  await expect(page).toHaveURL(new RegExp(`mois=${month}`));
  await expect(page.getByRole('link', { name: 'Ce mois' })).toHaveAttribute(
    'aria-current',
    'true',
  );

  await page
    .getByRole('button', { name: 'Envoyer le rapport du mois' })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __shared: Shared[] }).__shared.length,
      ),
    )
    .toBe(1);
  const [pdf] = await page.evaluate(
    () => (window as unknown as { __shared: Shared[] }).__shared,
  );
  expect(pdf).toMatchObject({
    name: `rapport-ventes-${month}.pdf`,
    type: 'application/pdf',
    head: '%PDF-',
  });
  expect(pdf!.body).toContain(`Rapport des ventes ${month}`);

  // Another month, chosen from the list.
  await page.getByText('Autre mois').click();
  const options = page.getByLabel('Mois').locator('option');
  await expect(options).toHaveCount(24);
  const earlier = await options.nth(2).getAttribute('value');
  await page.getByLabel('Mois').selectOption(earlier!);
  await page
    .getByRole('button', { name: 'Voir' })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`mois=${earlier}`));
  await expect(page.getByText('Aucune vente ce mois-là')).toBeVisible();
});

test('a seller sees their sales of the month, never the report', async ({
  page,
  context,
  baseURL,
}) => {
  await signInAs(context, 'moussa', baseURL!);
  await page.goto(`/espace/ventes?mois=${thisMonth()}`);
  await expect(page.getByRole('link', { name: 'Ce mois' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Envoyer le rapport du mois' }),
  ).toHaveCount(0);
  // Even asked directly, the report is refused.
  const res = await page.request.get(
    `/espace/ventes/rapport?mois=${thisMonth()}`,
  );
  expect(res.status()).toBe(403);
});
