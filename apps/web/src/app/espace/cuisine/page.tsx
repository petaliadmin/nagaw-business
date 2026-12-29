import {
  costChange,
  roleHasPermission,
  type DishDto,
  type KitchenDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { ChipLink, ChipRow, TradeNote } from '@/components/trade/parts';
import { setTicketStep } from '@/app/espace/salle/actions';
import { KeepFresh } from '@/components/trade/restaurant/clock';
import { CostNote } from '@/components/trade/restaurant/cost-note';
import { KitchenWall } from '@/components/trade/restaurant/kitchen';
import { GoldTouch } from '@/components/trade/restaurant/meal-forms';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requireRestaurant } from '@/lib/workspace/restaurant';

export const metadata: Metadata = { title: 'Cuisine — Nagaw Business' };

/** « Cuisine » (ADR-092): the tickets, the oldest first. */
async function Kitchen({ searchParams }: PageProps<'/espace/cuisine'>) {
  const shop = await requireRestaurant();
  if (!shop) return null;
  const { organization, api } = shop;
  const ready = (await searchParams).etat === 'pret';
  const [kitchen, menu] = await Promise.all([
    api<KitchenDto>('/restaurant/kitchen'),
    api<DishDto[]>('/restaurant/menu'),
  ]);
  if (!kitchen.ok)
    return <Alert tone="error">Cuisine indisponible : {kitchen.message}</Alert>;
  const now = new Date().toISOString();
  const canMove = roleHasPermission(organization.role, 'orders.manage');
  const { cooking, ready: done, settings } = kitchen.data;
  const tickets = ready ? done : cooking;
  const [first] = tickets;
  // The dish whose cost went up the most: seen where it is cooked.
  const [dearer] = (menu.ok ? menu.data : [])
    .filter((dish) => dish.onMenu && (costChange(dish)?.amount ?? 0) > 0)
    .sort((a, b) => costChange(b)!.amount - costChange(a)!.amount);
  return (
    <div className="flex w-full flex-col gap-[14px]">
      <KeepFresh />
      <TradePageTitle>Cuisine</TradePageTitle>
      <ChipRow label="Bons de cuisine">
        <ChipLink href="/espace/cuisine" chosen={!ready}>
          À préparer {cooking.length}
        </ChipLink>
        <ChipLink href="/espace/cuisine?etat=pret" chosen={ready}>
          Prêt {done.length}
        </ChipLink>
      </ChipRow>
      {tickets.length === 0 ? (
        <TradeNote tone="neutral" icon="pot">
          {ready
            ? 'Rien n’attend d’être servi.'
            : 'Rien à préparer. Les commandes de la salle arrivent ici toutes seules.'}
        </TradeNote>
      ) : (
        <KitchenWall
          tickets={tickets}
          warnMinutes={settings.warnMinutes}
          now={now}
          organizationId={organization.id}
          canMove={canMove}
          ready={ready}
        />
      )}
      {!ready && dearer && (
        <Link href="/espace/carte/couts" prefetch={false}>
          <CostNote dish={dearer} currency={organization.defaultCurrency} />
        </Link>
      )}
      {canMove && first && (
        <GoldTouch
          // Another ticket is another button: no answer of the last one.
          key={first.id}
          action={setTicketStep}
          organizationId={organization.id}
          fields={{ ticketId: first.id, step: ready ? 'served' : 'ready' }}
          icon="ok"
          label={`${first.name} : ${ready ? 'c’est servi' : 'c’est prêt'}`}
        />
      )}
    </div>
  );
}

export default function KitchenPage(props: PageProps<'/espace/cuisine'>) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Kitchen {...props} />
    </Suspense>
  );
}
