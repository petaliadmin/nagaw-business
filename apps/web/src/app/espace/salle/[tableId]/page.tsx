import { roleHasPermission, type DishDto, type FloorDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { EmptyCard } from '@/components/trade/restaurant/empty-card';
import { OrderCard } from '@/components/trade/restaurant/order-card';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requireRestaurant } from '@/lib/workspace/restaurant';

export const metadata: Metadata = { title: 'Table — Nagaw Business' };

/** A free table: how many they are, then what they eat (ADR-092). */
async function Table({ params }: PageProps<'/espace/salle/[tableId]'>) {
  const shop = await requireRestaurant();
  if (!shop) return null;
  const { organization, api } = shop;
  const { tableId } = await params;
  const [floor, menu] = await Promise.all([
    api<FloorDto>('/restaurant/floor'),
    api<DishDto[]>('/restaurant/menu'),
  ]);
  if (!floor.ok || !menu.ok)
    return (
      <Alert tone="error">
        Table indisponible :{' '}
        {!floor.ok ? floor.message : !menu.ok && menu.message}
      </Alert>
    );
  const table = floor.data.tables.find((t) => t.id === tableId);
  if (!table) notFound();
  if (table.meal) redirect(`/espace/commandes/${table.meal.orderId}`);
  const { role } = organization;
  const label = /^\d/.test(table.name) ? `Table ${table.name}` : table.name;
  const dishes = menu.data.filter((dish) => dish.onMenu);
  return (
    <>
      <TradePageTitle>{label}</TradePageTitle>
      {!roleHasPermission(role, 'orders.manage') ? (
        <Alert>Cette table est libre.</Alert>
      ) : dishes.length === 0 ? (
        <EmptyCard canEdit={roleHasPermission(role, 'catalog.manage')} />
      ) : (
        <OrderCard
          organizationId={organization.id}
          currency={organization.defaultCurrency}
          dishes={dishes}
          service="table"
          table={{
            id: table.id,
            name: table.name,
            label,
            seats: table.seats,
            round: table.shape === 'round',
          }}
        />
      )}
    </>
  );
}

export default function TablePage(props: PageProps<'/espace/salle/[tableId]'>) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Table {...props} />
    </Suspense>
  );
}
