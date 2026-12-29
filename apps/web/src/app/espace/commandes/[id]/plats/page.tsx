import {
  isOpenOrder,
  roleHasPermission,
  type DishDto,
  type OrderDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { EmptyCard } from '@/components/trade/restaurant/empty-card';
import { OrderCard } from '@/components/trade/restaurant/order-card';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requireRestaurant } from '@/lib/workspace/restaurant';

export const metadata: Metadata = {
  title: 'Ajouter des plats — Nagaw Business',
};

/** More dishes for a meal that runs (ADR-092). */
async function MoreDishes({
  params,
}: PageProps<'/espace/commandes/[id]/plats'>) {
  const shop = await requireRestaurant();
  if (!shop) return null;
  const { organization, api } = shop;
  const { id } = await params;
  const [order, menu] = await Promise.all([
    api<OrderDto>(`/orders/${encodeURIComponent(id)}`),
    api<DishDto[]>('/restaurant/menu'),
  ]);
  if (!order.ok && order.status === 404) notFound();
  if (!order.ok || !menu.ok)
    return (
      <Alert tone="error">
        Carte indisponible :{' '}
        {!order.ok ? order.message : !menu.ok && menu.message}
      </Alert>
    );
  const { meal } = order.data;
  const { role } = organization;
  if (
    !meal ||
    !isOpenOrder(order.data.status) ||
    !roleHasPermission(role, 'orders.manage')
  )
    redirect(`/espace/commandes/${order.data.id}`);
  const dishes = menu.data.filter((dish) => dish.onMenu);
  return (
    <>
      <TradePageTitle>{meal.name}</TradePageTitle>
      {dishes.length === 0 ? (
        <EmptyCard canEdit={roleHasPermission(role, 'catalog.manage')} />
      ) : (
        <OrderCard
          organizationId={organization.id}
          currency={organization.defaultCurrency}
          dishes={dishes}
          service={meal.service}
          order={{ id: order.data.id, guests: meal.guests }}
        />
      )}
    </>
  );
}

export default function MoreDishesPage(
  props: PageProps<'/espace/commandes/[id]/plats'>,
) {
  return (
    <Suspense fallback={<PageFallback />}>
      <MoreDishes {...props} />
    </Suspense>
  );
}
