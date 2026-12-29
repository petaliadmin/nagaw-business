import { costChange, roleHasPermission, type DishDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote, TradeRow, TradeTag } from '@/components/trade/parts';
import { CostNote } from '@/components/trade/restaurant/cost-note';
import { shopMoney } from '@/components/trade/shop-money';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requireRestaurant } from '@/lib/workspace/restaurant';

export const metadata: Metadata = { title: 'Coût des plats — Nagaw Business' };

/** « Coût des plats » (ADR-092): what each plate leaves, the least first. */
async function Costs() {
  const shop = await requireRestaurant();
  if (!shop) return null;
  const { organization, api } = shop;
  const menu = await api<DishDto[]>('/restaurant/menu');
  if (!menu.ok)
    return <Alert tone="error">Coûts indisponibles : {menu.message}</Alert>;
  const money = shopMoney(organization);
  const canEdit = roleHasPermission(organization.role, 'catalog.manage');
  const dishes = menu.data.filter((dish) => dish.onMenu);
  const costed = dishes
    .filter((dish) => dish.cost !== null)
    .sort((a, b) => a.price - a.cost! - (b.price - b.cost!));
  const without = dishes.filter((dish) => dish.cost === null);
  const [dearer] = costed
    .filter((dish) => (costChange(dish)?.amount ?? 0) > 0)
    .sort((a, b) => costChange(b)!.amount - costChange(a)!.amount);
  const row = (dish: DishDto) => {
    const inside = (
      <TradeRow
        title={dish.name}
        detail={
          dish.cost === null ? (
            dish.recipe.length > 0 ? (
              'Il manque un prix d’achat'
            ) : (
              'Recette à écrire'
            )
          ) : (
            <>Coûte {money(dish.cost)}</>
          )
        }
      >
        {dish.cost === null ? (
          <TradeTag tone="neutral">{money(dish.price)}</TradeTag>
        ) : (
          <span className="flex flex-col items-end gap-[3px]">
            {money(dish.price - dish.cost)}
            <TradeTag tone={dish.price <= dish.cost ? 'danger' : 'success'}>
              {dish.price > 0
                ? `${Math.round(((dish.price - dish.cost) / dish.price) * 100)} %`
                : '0 %'}
            </TradeTag>
          </span>
        )}
      </TradeRow>
    );
    return (
      <li key={dish.productId}>
        {canEdit ? (
          <Link
            href={`/espace/carte/${dish.productId}`}
            prefetch={false}
            className="block"
          >
            {inside}
          </Link>
        ) : (
          inside
        )}
      </li>
    );
  };
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Coût des plats</TradePageTitle>
      {dearer && (
        <CostNote dish={dearer} currency={organization.defaultCurrency} />
      )}
      {costed.length > 0 && (
        <section aria-label="Ce que chaque part rapporte">
          <h2 className="metier-title text-[1.3125rem]">
            Ce que chaque part rapporte
          </h2>
          <ul>{costed.map(row)}</ul>
        </section>
      )}
      {without.length > 0 && (
        <section aria-label="Sans coût">
          <h2 className="metier-title text-[1.3125rem]">Sans coût</h2>
          <ul>{without.map(row)}</ul>
        </section>
      )}
      {costed.length === 0 && (
        <TradeNote tone="neutral" icon="calc">
          Écrivez la recette d’un plat : riz, poisson, huile. Vous saurez ce
          qu’il coûte, et ce qu’il vous laisse.
        </TradeNote>
      )}
    </div>
  );
}

export default function CostsPage() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Costs />
    </Suspense>
  );
}
