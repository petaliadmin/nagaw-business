import { expect, test } from '@playwright/test';
import { openSlowly } from '../support/slow';

// The public storefront: customers come from WhatsApp, often on a slow phone.
test('the search keeps what is typed while the page is still loading', async ({
  page,
}) => {
  const release = await openSlowly(page, '/b/chez-aissatou');
  const field = page.getByRole('searchbox', { name: 'Chercher un article' });
  await field.fill('riz');
  release();
  await expect(page.getByText('Savon de Marseille')).toHaveCount(0);
  await expect(page.getByText('Riz parfumé').first()).toBeVisible();
  await expect(field).toHaveValue('riz');
});
