import { roleHasPermission, type TelephonySettingsDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TelephonySettingsForm } from '@/components/trade/phones/repair-forms';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePhoneShop } from '@/lib/workspace/phone-shop';

export const metadata: Metadata = { title: 'Vos tarifs — Nagaw Business' };

async function Prices() {
  const shop = await requirePhoneShop();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'organization.update'))
    return <Alert>Le propriétaire règle les tarifs.</Alert>;
  const settings = await api<TelephonySettingsDto>('/telephony/settings');
  if (!settings.ok)
    return (
      <Alert tone="error">Tarifs indisponibles : {settings.message}</Alert>
    );
  return (
    <>
      <TradePageTitle>Vos tarifs</TradePageTitle>
      <p>
        Le prix se met tout seul quand vous touchez ce qui est cassé. Vous
        pouvez toujours le changer sur la réparation.
      </p>
      <TelephonySettingsForm
        organizationId={organization.id}
        settings={settings.data}
      />
    </>
  );
}

export default function PricesPage() {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <Prices />
    </Suspense>
  );
}
