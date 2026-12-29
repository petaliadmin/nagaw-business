import {
  MEAL_SERVICE_LABELS,
  roleHasPermission,
  type FloorDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import {
  ChipLink,
  ChipRow,
  PAGE_ACTION,
  PageAction,
  TradeNote,
} from '@/components/trade/parts';
import { KeepFresh } from '@/components/trade/restaurant/clock';
import {
  FloorGrid,
  MealRows,
  nextInRoom,
} from '@/components/trade/restaurant/floor';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { buttonClasses } from '@/components/ui/button-styles';
import { PageFallback } from '@/components/ui/page-fallback';
import { SERVICE_VIEWS, serviceView, type ServiceView } from '@/lib/restaurant';
import { requireRestaurant } from '@/lib/workspace/restaurant';

export const metadata: Metadata = { title: 'Salle — Nagaw Business' };

const HREF: Record<ServiceView, string> = {
  salle: '/espace/salle',
  emporter: '/espace/salle?vue=emporter',
  livraison: '/espace/salle?vue=livraison',
};

/** « Salle » (ADR-092): the tables as they are, then what goes out. */
async function Room({ searchParams }: PageProps<'/espace/salle'>) {
  const shop = await requireRestaurant();
  if (!shop) return null;
  const { organization, api } = shop;
  const view = serviceView((await searchParams).vue);
  const floor = await api<FloorDto>('/restaurant/floor');
  if (!floor.ok)
    return <Alert tone="error">Salle indisponible : {floor.message}</Alert>;
  const now = new Date().toISOString();
  const { role, defaultCurrency: currency } = organization;
  const canServe = roleHasPermission(role, 'orders.manage');
  const canSet = roleHasPermission(role, 'organization.update');
  const { tables, away } = floor.data;
  const service = SERVICE_VIEWS[view];
  const meals = away.filter((meal) => meal.service === service);
  const next = canServe ? nextInRoom(floor.data, currency) : null;
  return (
    <div className="flex w-full flex-col gap-[14px]">
      <KeepFresh />
      <TradePageTitle>Salle</TradePageTitle>
      <ChipRow label="Où">
        {(Object.keys(SERVICE_VIEWS) as ServiceView[]).map((key) => {
          const count = away.filter(
            (meal) => meal.service === SERVICE_VIEWS[key],
          ).length;
          return (
            <ChipLink key={key} href={HREF[key]} chosen={key === view}>
              {MEAL_SERVICE_LABELS[SERVICE_VIEWS[key]]}
              {count > 0 && ` ${count}`}
            </ChipLink>
          );
        })}
      </ChipRow>
      {view === 'salle' ? (
        tables.length === 0 ? (
          <TradeNote tone="neutral" icon="table">
            {canSet
              ? 'Dites combien de tables vous avez : la salle se dessine toute seule.'
              : 'Le propriétaire n’a pas encore placé les tables.'}
          </TradeNote>
        ) : (
          <FloorGrid
            tables={tables}
            currency={currency}
            now={now}
            canServe={canServe}
          />
        )
      ) : meals.length === 0 ? (
        <p>
          {view === 'livraison'
            ? 'Aucune livraison en cours.'
            : 'Rien à emporter pour l’instant.'}
        </p>
      ) : (
        <MealRows
          meals={meals}
          label={MEAL_SERVICE_LABELS[service]}
          currency={currency}
          now={now}
        />
      )}
      {view === 'salle' && canSet && (
        <Link
          href="/espace/salle/reglages"
          prefetch={false}
          className={buttonClasses('secondary', 'self-start')}
        >
          {tables.length === 0 ? 'Placer les tables' : 'Tables et temps'}
        </Link>
      )}
      {canServe &&
        (view === 'salle' ? (
          next && (
            <PageAction>
              <Link href={next.href} prefetch={false} className={PAGE_ACTION}>
                <TradeIcon name={next.icon} stroke={2.6} />
                {next.label}
              </Link>
            </PageAction>
          )
        ) : (
          <PageAction>
            <Link
              href={`/espace/commandes/nouvelle?vue=${view}`}
              prefetch={false}
              className={PAGE_ACTION}
            >
              <TradeIcon name="plus" stroke={2.6} />
              {view === 'livraison'
                ? 'Prendre une livraison'
                : 'Prendre à emporter'}
            </Link>
          </PageAction>
        ))}
    </div>
  );
}

export default function RoomPage(props: PageProps<'/espace/salle'>) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Room {...props} />
    </Suspense>
  );
}
