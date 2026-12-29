import {
  roleHasPermission,
  type DishDto,
  type FloorDto,
  type ProductDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeStat } from '@/components/trade/parts';
import { CostNote } from '@/components/trade/restaurant/cost-note';
import {
  DishForm,
  PutOnMenu,
  RecipeForm,
} from '@/components/trade/restaurant/dish-forms';
import { shopMoney } from '@/components/trade/shop-money';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { requireRestaurant } from '@/lib/workspace/restaurant';

export const metadata: Metadata = { title: 'Plat — Nagaw Business' };

/** One dish: what it costs, how long it takes, how it is served. */
async function Dish({ params }: PageProps<'/espace/carte/[id]'>) {
  const shop = await requireRestaurant();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'catalog.manage'))
    return <Alert>Le propriétaire ou un gérant fait la carte.</Alert>;
  const { id } = await params;
  const [menu, goods, floor] = await Promise.all([
    api<DishDto[]>('/restaurant/menu'),
    api<ProductDto[]>('/products?kind=product&limit=100'),
    api<FloorDto>('/restaurant/floor'),
  ]);
  if (!menu.ok || !goods.ok || !floor.ok)
    return (
      <Alert tone="error">
        Plat indisponible :{' '}
        {[menu, goods, floor]
          .flatMap((result) => (result.ok ? [] : [result.message]))
          .join(' ')}
      </Alert>
    );
  const dish = menu.data.find((d) => d.productId === id);
  if (!dish) notFound();
  const money = shopMoney(organization);
  const currency = organization.defaultCurrency;
  const card = new Set(
    menu.data.filter((d) => d.onMenu).map((d) => d.productId),
  );
  const written = new Set(dish.recipe.map((line) => line.productId));
  const ingredients = goods.data
    .filter(
      (product) =>
        !product.systemRole &&
        product.id !== dish.productId &&
        // A dish is not an ingredient, unless the recipe says so.
        (!card.has(product.id) || written.has(product.id)),
    )
    .map((product) => ({
      id: product.id,
      name: product.name,
      unit: product.unit,
      unitCost: product.purchasePrice,
    }));
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>{dish.name}</TradePageTitle>
      <dl className="grid grid-cols-3 gap-[8px]">
        <TradeStat value={money(dish.price)} label="Prix" />
        <TradeStat
          value={dish.cost === null ? 'À écrire' : money(dish.cost)}
          label="Coût"
          hideable
        />
        <TradeStat
          value={dish.cost === null ? '—' : money(dish.price - dish.cost)}
          label="Marge"
          hideable
        />
      </dl>
      <CostNote dish={dish} currency={currency} />
      <FoldCard title="Recette, pour une part" defaultOpen>
        <RecipeForm
          key={JSON.stringify(dish.recipe)}
          organizationId={organization.id}
          dish={dish}
          ingredients={ingredients}
          currency={currency}
        />
      </FoldCard>
      <FoldCard title="Temps, piment, à côté">
        <DishForm
          organizationId={organization.id}
          dish={dish}
          defaultMinutes={floor.data.settings.dishMinutes}
        />
      </FoldCard>
      <div className="flex flex-wrap gap-[10px]">
        <PutOnMenu
          organizationId={organization.id}
          productId={dish.productId}
          name={dish.name}
          on={!dish.onMenu}
        />
        <Link
          href={`/espace/produits/${dish.productId}`}
          prefetch={false}
          className="flex min-h-[48px] items-center font-bold text-trade-link underline underline-offset-4"
        >
          Changer le prix ou le nom
        </Link>
      </div>
    </div>
  );
}

export default function DishPage(props: PageProps<'/espace/carte/[id]'>) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Dish {...props} />
    </Suspense>
  );
}
