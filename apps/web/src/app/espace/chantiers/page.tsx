import {
  roleHasPermission,
  type CustomerDto,
  type ProductDto,
  type WorksiteSettingsDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Estimator } from '@/components/trade/hardware/estimator';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { worksiteProduct } from '@/lib/hardware';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Chantiers — Nagaw Business' };

/** « Chantiers » (ADR-090): from the sizes to the quote. */
async function Worksites({ searchParams }: PageProps<'/espace/chantiers'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  // The tool of one trade: elsewhere there is nothing here.
  if (organization.trade !== 'quincaillerie') redirect('/espace');
  if (!roleHasPermission(organization.role, 'quotes.manage'))
    return <Alert>Votre rôle ne permet pas de préparer un devis.</Alert>;
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [settings, products, customers] = await Promise.all([
    api<WorksiteSettingsDto>('/worksites/settings'),
    api<ProductDto[]>('/products?kind=product'),
    api<CustomerDto[]>('/customers'),
  ]);
  if (!settings.ok || !products.ok || !customers.ok)
    return (
      <Alert tone="error">
        Calcul indisponible :{' '}
        {[settings, products, customers]
          .flatMap((result) => (result.ok ? [] : [result.message]))
          .join(' ')}
      </Alert>
    );
  const { client } = await searchParams;
  return (
    <Estimator
      organizationId={organization.id}
      currency={organization.defaultCurrency}
      settings={settings.data}
      products={products.data.map(worksiteProduct)}
      customers={customers.data.map(({ id, name, wholesale }) => ({
        id,
        name,
        wholesale,
      }))}
      canSetRates={roleHasPermission(organization.role, 'organization.update')}
      customerId={customers.data.find((c) => c.id === client)?.id}
    />
  );
}

export default function WorksitesPage(props: PageProps<'/espace/chantiers'>) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <Worksites {...props} />
    </Suspense>
  );
}
