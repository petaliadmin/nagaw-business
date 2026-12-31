import {
  roleHasPermission,
  type CustomerDto,
  type ProductDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePharmacy } from '@/lib/workspace/pharmacy';
import { PrescriptionForm } from '@/components/trade/pharmacy/prescription-forms';
import { todayIn } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Recevoir une ordonnance — Nagaw Business',
};

async function NewPrescription({
  searchParams,
}: PageProps<'/espace/ordonnances/nouvelle'>) {
  const shop = await requirePharmacy();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'sales.create'))
    return <Alert>Votre rôle ne permet pas de recevoir une ordonnance.</Alert>;
  const { patient } = await searchParams;
  const [products, people] = await Promise.all([
    api<ProductDto[]>('/products'),
    api<CustomerDto[]>('/customers'),
  ]);
  if (!products.ok || !people.ok)
    return (
      <Alert tone="error">
        Formulaire indisponible :{' '}
        {!products.ok ? products.message : !people.ok && people.message}
      </Alert>
    );
  return (
    <>
      <TradePageTitle>Recevoir une ordonnance</TradePageTitle>
      <PrescriptionForm
        organizationId={organization.id}
        currency={organization.defaultCurrency}
        medicines={products.data.map(({ id, name, salePrice }) => ({
          id,
          name,
          price: salePrice,
        }))}
        patients={people.data.map(({ id, name, phone }) => ({
          id,
          name,
          phone,
        }))}
        today={todayIn(organization.timezone)}
        initialPatient={
          people.data.some((person) => person.id === patient)
            ? String(patient)
            : ''
        }
      />
    </>
  );
}

export default function NewPrescriptionPage(
  props: PageProps<'/espace/ordonnances/nouvelle'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <NewPrescription {...props} />
    </Suspense>
  );
}
