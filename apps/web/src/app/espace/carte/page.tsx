import {
  isFinished,
  roleHasPermission,
  type DishDto,
  type ProductDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import {
  PAGE_ACTION,
  PageAction,
  TradeNote,
  TradeRow,
} from '@/components/trade/parts';
import { MenuRows, PutOnMenu } from '@/components/trade/restaurant/dish-forms';
import { shopMoney } from '@/components/trade/shop-money';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { inSection, sectionsOf } from '@/lib/restaurant';
import { requireRestaurant } from '@/lib/workspace/restaurant';

export const metadata: Metadata = { title: 'Menu du jour — Nagaw Business' };

/** « Menu du jour » (ADR-092): what is served, how many plates are left. */
async function Card() {
  const shop = await requireRestaurant();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  const canEdit = roleHasPermission(role, 'catalog.manage');
  const [menu, goods] = await Promise.all([
    api<DishDto[]>('/restaurant/menu'),
    canEdit ? api<ProductDto[]>('/products?limit=100') : null,
  ]);
  if (!menu.ok)
    return <Alert tone="error">Menu indisponible : {menu.message}</Alert>;
  const money = shopMoney(organization);
  const dishes = menu.data.filter((dish) => dish.onMenu);
  const over = dishes.filter(isFinished).length;
  const used = new Set(
    menu.data.flatMap((dish) => dish.recipe.map((line) => line.productId)),
  );
  const on = new Set(dishes.map((dish) => dish.productId));
  // An ingredient of a recipe is not proposed as a dish.
  const others = (goods?.ok ? goods.data : []).filter(
    (product) =>
      !product.systemRole &&
      !product.openPrice &&
      !on.has(product.id) &&
      !used.has(product.id),
  );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Menu du jour</TradePageTitle>
      {goods && !goods.ok && (
        <Alert tone="error">Produits indisponibles : {goods.message}</Alert>
      )}
      {dishes.length === 0 ? (
        <TradeNote tone="neutral" icon="book">
          Votre carte est vide : mettez vos plats et vos boissons, avec leur
          prix.
        </TradeNote>
      ) : (
        <>
          {over > 0 && (
            <TradeNote tone="warning" icon="warn">
              {over > 1 ? `${over} plats sont finis` : 'Un plat est fini'} pour
              aujourd’hui. Demain, tout revient à la carte.
            </TradeNote>
          )}
          {sectionsOf(dishes).map((section) => (
            <section key={section} aria-label={section}>
              <h2 className="metier-title text-[1.3125rem]">{section}</h2>
              <MenuRows
                organizationId={organization.id}
                dishes={dishes.filter((dish) => inSection(dish, section))}
                label={section}
                currency={organization.defaultCurrency}
                canCount={roleHasPermission(role, 'orders.manage')}
                canEdit={canEdit}
              />
            </section>
          ))}
        </>
      )}
      {others.length > 0 && (
        <FoldCard title="Pas à la carte" defaultOpen={dishes.length === 0}>
          <ul>
            {others.map((product) => (
              <li key={product.id}>
                <TradeRow
                  title={product.name}
                  detail={money(product.salePrice)}
                >
                  <PutOnMenu
                    organizationId={organization.id}
                    productId={product.id}
                    name={product.name}
                    on
                  />
                </TradeRow>
              </li>
            ))}
          </ul>
        </FoldCard>
      )}
      {canEdit && (
        <PageAction>
          <Link href="/espace/carte/nouveau" className={PAGE_ACTION}>
            <TradeIcon name="plus" stroke={2.6} />
            Ajouter un plat
          </Link>
        </PageAction>
      )}
    </div>
  );
}

export default function CardPage() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Card />
    </Suspense>
  );
}
