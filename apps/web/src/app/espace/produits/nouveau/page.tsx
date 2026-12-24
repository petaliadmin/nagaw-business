import {
  roleHasPermission,
  sameBarcode,
  type CategoryDto,
  type ProductDto,
  type TaxRateDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { PageFallback } from '@/components/ui/page-fallback';
import { PageHeader } from '@/components/ui/page-header';
import { apiAsUser } from '@/lib/api/server';
import { requireReadyWorkspace } from '@/lib/workspace/load';
import { CATALOG_NOUNS } from '@/lib/catalog/offer';
import { ProductForm } from '../product-form';

export const metadata: Metadata = {
  title: 'Ajouter un produit ou un service — Nagaw Business',
};

async function NewProduct({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  // From the ticket of a « Vente au montant » (ADR-069).
  const params = await searchParams;
  const one = (value: string | string[] | undefined) =>
    typeof value === 'string' ? value : '';
  const name = one(params.nom).trim().slice(0, 120);
  const price = Number(one(params.prix));
  // A code read at the caisse for a product the shop does not have yet
  // (ADR-078); the API checks it like a typed one.
  const barcode = one(params.code).trim().slice(0, 32);
  const prefill =
    name || barcode
      ? {
          name,
          salePrice: Number.isInteger(price) && price > 0 ? price : null,
          barcode,
        }
      : undefined;
  const header = (
    <PageHeader
      title={`Ajouter un ${CATALOG_NOUNS[organization.offer]}`}
      description="Seuls le nom et le prix sont obligatoires. Vous pourrez tout modifier ensuite."
    />
  );
  if (!roleHasPermission(organization.role, 'catalog.manage')) {
    return (
      <>
        {header}
        <Alert>
          Seuls le propriétaire et les gérants ajoutent des produits et des
          services.
        </Alert>
      </>
    );
  }

  const [categories, taxRates, sameCode] = await Promise.all([
    apiAsUser<CategoryDto[]>(accessToken, {
      path: '/product-categories',
      organizationId: organization.id,
    }),
    apiAsUser<TaxRateDto[]>(accessToken, {
      path: '/tax-rates',
      organizationId: organization.id,
    }),
    // A scanned box the shop already sells: said before the form, with
    // the way to that product (the API refuses the code anyway).
    barcode
      ? apiAsUser<ProductDto[]>(accessToken, {
          path: `/products?${new URLSearchParams({ q: barcode })}`,
          organizationId: organization.id,
        })
      : null,
  ]);
  if (sameCode && !sameCode.ok)
    console.warn('Recherche du code scanné indisponible', sameCode.message);
  const known = sameCode?.ok
    ? sameCode.data.find(
        (p) =>
          (p.barcode !== null && sameBarcode(p.barcode, barcode)) ||
          p.units.some(
            (u) => u.barcode !== null && sameBarcode(u.barcode, barcode),
          ),
      )
    : undefined;
  if (!categories.ok || !taxRates.ok) {
    const failed = !categories.ok ? categories : taxRates;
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
      {known && (
        <Alert>
          Le code {barcode} est déjà celui de « {known.name} ».{' '}
          <Link
            href={`/espace/produits/${known.id}`}
            className="font-bold underline underline-offset-4"
          >
            Voir ce produit
          </Link>
        </Alert>
      )}
      <Card>
        <ProductForm
          timed={organization.trade === 'beaute'}
          hardware={organization.trade === 'quincaillerie'}
          offer={organization.offer}
          countsStockByDefault={organization.countsStockByDefault}
          organizationId={organization.id}
          currency={organization.defaultCurrency}
          categories={categories.data.filter((c) => c.status === 'active')}
          taxRates={taxRates.data.filter((t) => t.status === 'active')}
          prefill={prefill}
        />
      </Card>
    </>
  );
}

export default function NewProductPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <NewProduct searchParams={searchParams} />
    </Suspense>
  );
}
