import {
  roleHasPermission,
  type CategoryDto,
  type FloorDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { NewDishForm } from '@/components/trade/restaurant/dish-forms';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requireRestaurant } from '@/lib/workspace/restaurant';

export const metadata: Metadata = { title: 'Nouveau plat — Nagaw Business' };

async function NewDish() {
  const shop = await requireRestaurant();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'catalog.manage'))
    return <Alert>Le propriétaire ou un gérant fait la carte.</Alert>;
  const [categories, floor] = await Promise.all([
    api<CategoryDto[]>('/product-categories'),
    api<FloorDto>('/restaurant/floor'),
  ]);
  if (!categories.ok || !floor.ok)
    return (
      <Alert tone="error">
        Formulaire indisponible :{' '}
        {!categories.ok ? categories.message : !floor.ok && floor.message}
      </Alert>
    );
  return (
    <>
      <TradePageTitle>Nouveau plat</TradePageTitle>
      <NewDishForm
        organizationId={organization.id}
        categories={categories.data
          .filter((category) => category.status === 'active')
          .map(({ id, name }) => ({ id, name }))}
        defaultMinutes={floor.data.settings.dishMinutes}
      />
    </>
  );
}

export default function NewDishPage() {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <NewDish />
    </Suspense>
  );
}
