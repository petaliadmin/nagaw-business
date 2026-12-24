import {
  roleHasPermission,
  type CustomerDto,
  type MeasuredCustomerDto,
  type ProductDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TakeOutfitOrder } from '@/components/trade/couture/take-order';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { PageHeader } from '@/components/ui/page-header';
import { apiAsUser } from '@/lib/api/server';
import { todayIn } from '@/lib/format';
import { requireReadyWorkspace } from '@/lib/workspace/load';
import { OrderForm } from '../order-form';

export const metadata: Metadata = {
  title: 'Nouvelle commande — Nagaw Business',
};

async function NewOrder({
  searchParams,
}: PageProps<'/espace/commandes/nouvelle'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  const header = <PageHeader title="Nouvelle commande" />;
  if (
    !organization.ordersEnabled ||
    !roleHasPermission(organization.role, 'orders.manage')
  )
    return (
      <>
        {header}
        <Alert>
          {organization.ordersEnabled
            ? 'Votre rôle ne permet pas de prendre une commande.'
            : 'Les commandes ne sont pas activées : Paramètres › Mon application.'}
        </Alert>
      </>
    );
  // A workshop takes an outfit and its measurements (ADR-087).
  if (organization.trade === 'couture') {
    const api = <T,>(path: string) =>
      apiAsUser<T>(accessToken, { path, organizationId: organization.id });
    const [people, measured, models, goods] = await Promise.all([
      api<CustomerDto[]>('/customers'),
      api<MeasuredCustomerDto[]>('/measurements'),
      api<ProductDto[]>('/products?kind=service&limit=12'),
      api<ProductDto[]>('/products?kind=product&limit=100'),
    ]);
    if (!people.ok || !measured.ok || !models.ok || !goods.ok)
      return (
        <Alert tone="error">
          Formulaire indisponible :{' '}
          {[people, measured, models, goods]
            .flatMap((result) => (result.ok ? [] : [result.message]))
            .join(' ')}
        </Alert>
      );
    const { client } = await searchParams;
    return (
      <TakeOutfitOrder
        organizationId={organization.id}
        currency={organization.defaultCurrency}
        today={todayIn(organization.timezone)}
        customers={people.data.map(({ id, name, phone }) => ({
          id,
          name,
          phone,
        }))}
        measured={Object.fromEntries(
          measured.data.map(({ customer, last }) => [customer.id, last]),
        )}
        models={models.data.map(({ id, name, salePrice, openPrice }) => ({
          id,
          name,
          salePrice,
          openPrice,
        }))}
        // Sold by the metre: what a workshop cuts.
        fabrics={goods.data
          .filter((product) => product.unit === 'metre')
          .map(({ id, name, trackStock, stockQuantity }) => ({
            id,
            name,
            left: trackStock ? stockQuantity : null,
          }))}
        customerId={people.data.find((c) => c.id === client)?.id}
      />
    );
  }
  const [customers, products] = await Promise.all([
    apiAsUser<CustomerDto[]>(accessToken, {
      path: '/customers?limit=100',
      organizationId: organization.id,
    }),
    apiAsUser<ProductDto[]>(accessToken, {
      path: '/products?limit=100',
      organizationId: organization.id,
    }),
  ]);
  if (!customers.ok || !products.ok) {
    const failed = !customers.ok ? customers : products;
    return (
      <>
        {header}
        <Alert tone="error">
          Formulaire indisponible : {!failed.ok && failed.message}
        </Alert>
      </>
    );
  }
  return (
    <>
      {header}
      <OrderForm
        organizationId={organization.id}
        currency={organization.defaultCurrency}
        today={todayIn(organization.timezone)}
        customers={customers.data}
        products={products.data}
      />
    </>
  );
}

export default function NewOrderPage(
  props: PageProps<'/espace/commandes/nouvelle'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <NewOrder {...props} />
    </Suspense>
  );
}
