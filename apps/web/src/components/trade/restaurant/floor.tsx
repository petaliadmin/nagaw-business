import type { DiningTableDto, FloorDto, MealSummaryDto } from '@nagaw/shared';
import Link from 'next/link';
import { tradeMoney } from '../money';
import { TradeRow, TradeTag } from '../parts';
import { Since } from './clock';

const LOOK = {
  free: 'border-2 border-line bg-canvas text-ink',
  cooking: 'bg-[color-mix(in_srgb,var(--trade)_17%,white)] text-ink',
  served: 'bg-[color-mix(in_srgb,var(--trade)_17%,white)] text-ink',
  ready: 'bg-trade text-white',
  bill: 'bg-gold text-night',
};
const HEARD = {
  cooking: 'en cuisine',
  served: 'servie',
  ready: 'plats prêts',
  bill: 'veut payer',
};

function Tile({
  table,
  currency,
  now,
  canServe,
}: {
  table: DiningTableDto;
  currency: string;
  now: string;
  canServe: boolean;
}) {
  const { meal } = table;
  const state = meal?.state ?? 'free';
  const long = table.name.length > 3;
  const inside = (
    <>
      <span className="sr-only">Table </span>
      <b
        className={`metier-title max-w-full truncate px-[8px] ${long ? 'text-[1.125rem]' : 'text-[1.9375rem]'}`}
      >
        {table.name}
      </b>
      <span className="text-[0.9375rem] font-bold">
        {!meal ? (
          'Libre'
        ) : meal.state === 'bill' ? (
          tradeMoney(meal.remaining, currency)
        ) : meal.state === 'ready' ? (
          'À servir'
        ) : (
          <Since from={meal.startedAt} now={now} />
        )}
      </span>
      {meal && <span className="sr-only">, {HEARD[meal.state]}</span>}
    </>
  );
  const shape = `flex h-[104px] flex-col items-center justify-center gap-[3px] text-center ${
    table.shape === 'round' ? 'rounded-[52px]' : 'rounded-[20px]'
  } ${LOOK[state]}`;
  if (!meal && !canServe) return <div className={shape}>{inside}</div>;
  return (
    <Link
      href={
        meal ? `/espace/commandes/${meal.orderId}` : `/espace/salle/${table.id}`
      }
      prefetch={false}
      className={shape}
    >
      {inside}
    </Link>
  );
}

/** The room as it is: free, being served, waiting to pay. */
export function FloorGrid({
  tables,
  currency,
  now,
  canServe,
}: {
  tables: DiningTableDto[];
  currency: string;
  now: string;
  canServe: boolean;
}) {
  return (
    <>
      <ul
        aria-label="Tables"
        className="grid grid-cols-3 gap-[10px] sm:grid-cols-4 lg:grid-cols-6"
      >
        {tables.map((table) => (
          <li key={table.id}>
            <Tile
              table={table}
              currency={currency}
              now={now}
              canServe={canServe}
            />
          </li>
        ))}
      </ul>
      <ul
        aria-hidden
        className="flex flex-wrap gap-x-[16px] gap-y-[6px] text-[0.9375rem] font-semibold"
      >
        {(
          [
            ['Libre', 'border-2 border-ink'],
            [
              'Occupée',
              'border-2 border-[#d9a9a8] bg-[color-mix(in_srgb,var(--trade)_17%,white)]',
            ],
            ['À servir', 'bg-trade'],
            ['Veut payer', 'bg-gold'],
          ] as const
        ).map(([label, look]) => (
          <li key={label} className="flex items-center gap-[7px]">
            <span className={`size-[16px] rounded-[5px] ${look}`} />
            {label}
          </li>
        ))}
      </ul>
    </>
  );
}

export const MEAL_TAGS = {
  cooking: <TradeTag tone="neutral">En cuisine</TradeTag>,
  ready: <TradeTag tone="success">Prêt</TradeTag>,
  served: <TradeTag tone="neutral">Servi</TradeTag>,
  bill: <TradeTag tone="warning">Veut payer</TradeTag>,
};

/** Meals without a table: taken away, delivered. */
export function MealRows({
  meals,
  label,
  currency,
  now,
}: {
  meals: MealSummaryDto[];
  label: string;
  currency: string;
  now: string;
}) {
  return (
    <ul aria-label={label}>
      {meals.map((meal) => (
        <li key={meal.orderId}>
          <Link
            href={`/espace/commandes/${meal.orderId}`}
            prefetch={false}
            className="block"
          >
            <TradeRow
              title={meal.name}
              detail={
                <>
                  {meal.customerName && `${meal.customerName}, `}
                  <Since from={meal.startedAt} now={now} />
                </>
              }
            >
              <span className="flex flex-col items-end gap-[3px]">
                {meal.remaining > 0
                  ? tradeMoney(meal.remaining, currency)
                  : 'Payé'}
                {MEAL_TAGS[meal.state]}
              </span>
            </TradeRow>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** What the gold button of the room does: the first thing that waits. */
export function nextInRoom(
  { tables }: Pick<FloorDto, 'tables'>,
  currency: string,
): { href: string; label: string; icon: 'pot' | 'till' | 'table' } | null {
  const waiting = (state: MealSummaryDto['state']) =>
    tables
      .flatMap((table) => (table.meal?.state === state ? [table.meal] : []))
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt))[0];
  const ready = waiting('ready');
  if (ready)
    return {
      href: `/espace/commandes/${ready.orderId}`,
      label: `Servir ${ready.name.replace(/^Table /, 'la table ')}`,
      icon: 'pot',
    };
  const bill = waiting('bill');
  if (bill)
    return {
      href: `/espace/commandes/${bill.orderId}`,
      label: `${bill.name} : ${tradeMoney(bill.remaining, currency)}`,
      icon: 'till',
    };
  const free = tables.find((table) => !table.meal);
  return free
    ? {
        href: `/espace/salle/${free.id}`,
        label: `Prendre la table ${free.name}`,
        icon: 'table',
      }
    : null;
}
