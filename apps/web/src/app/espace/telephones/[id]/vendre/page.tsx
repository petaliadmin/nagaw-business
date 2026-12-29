import {
  roleHasPermission,
  type CustomerDto,
  type HandsetDetailDto,
  type TelephonySettingsDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { SellForm } from '@/components/trade/phones/sell-form';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { todayIn } from '@/lib/format';
import { requirePhoneShop } from '@/lib/workspace/phone-shop';

export const metadata: Metadata = {
  title: 'Vendre un téléphone — Nagaw Business',
};

async function Sell({ params }: PageProps<'/espace/telephones/[id]/vendre'>) {
  const shop = await requirePhoneShop();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'sales.create'))
    return <Alert>Votre rôle ne permet pas de vendre.</Alert>;
  const { id } = await params;
  const [handset, settings, customers] = await Promise.all([
    api<HandsetDetailDto>(`/handsets/${encodeURIComponent(id)}`),
    api<TelephonySettingsDto>('/telephony/settings'),
    api<CustomerDto[]>('/customers'),
  ]);
  if (!handset.ok && handset.status === 404) notFound();
  if (!handset.ok || !settings.ok || !customers.ok)
    return (
      <Alert tone="error">
        Vente indisponible :{' '}
        {[handset, settings, customers]
          .flatMap((result) => (result.ok ? [] : [result.message]))
          .join(' ')}
      </Alert>
    );
  // Sold a moment ago, or from another phone: its passport says so.
  if (handset.data.sale) redirect(`/espace/telephones/${handset.data.id}`);
  return (
    <>
      <TradePageTitle>Vendre un téléphone</TradePageTitle>
      <SellForm
        organizationId={organization.id}
        handset={handset.data}
        customers={customers.data.map(({ id: key, name, phone }) => ({
          id: key,
          name,
          phone,
        }))}
        settings={settings.data}
        currency={organization.defaultCurrency}
        today={todayIn(organization.timezone)}
      />
    </>
  );
}

export default function SellPage(
  props: PageProps<'/espace/telephones/[id]/vendre'>,
) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Sell {...props} />
    </Suspense>
  );
}
