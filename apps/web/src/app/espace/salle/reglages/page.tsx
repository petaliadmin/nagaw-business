import { roleHasPermission, type FloorDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import {
  AddTablesForm,
  RestaurantSettingsForm,
  TablesList,
} from '@/components/trade/restaurant/settings-forms';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { requireRestaurant } from '@/lib/workspace/restaurant';

export const metadata: Metadata = {
  title: 'Tables et temps — Nagaw Business',
};

async function Settings() {
  const shop = await requireRestaurant();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'organization.update'))
    return <Alert>Le propriétaire place les tables.</Alert>;
  const floor = await api<FloorDto>('/restaurant/floor');
  if (!floor.ok)
    return <Alert tone="error">Salle indisponible : {floor.message}</Alert>;
  const { tables, settings } = floor.data;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Tables et temps</TradePageTitle>
      <FoldCard title="Ajouter des tables" defaultOpen={tables.length === 0}>
        <AddTablesForm
          // Added: the form starts again.
          key={tables.length}
          organizationId={organization.id}
          first={tables.length === 0}
        />
      </FoldCard>
      <FoldCard title="Temps des plats">
        <RestaurantSettingsForm
          organizationId={organization.id}
          settings={settings}
        />
      </FoldCard>
      {tables.length > 0 && (
        <TablesList organizationId={organization.id} tables={tables} />
      )}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <Settings />
    </Suspense>
  );
}
