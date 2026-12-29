import type { FloorDto, MealSummaryDto } from '@nagaw/shared';
import Link from 'next/link';
import { tradeMoney } from '../money';
import { TradeRow, TradeTag } from '../parts';

/** What cannot wait in a restaurant: three lines at most. */
export function RestaurantToday({
  floor,
  currency,
}: {
  floor: FloorDto;
  currency: string;
}) {
  const meals = [
    ...floor.tables.flatMap((table) => (table.meal ? [table.meal] : [])),
    ...floor.away,
  ].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const ready = meals.find((meal) => meal.state === 'ready');
  const bill = meals.find((meal) => meal.state === 'bill');
  const [buy] = floor.toBuy;
  if (!ready && !bill && !buy) return null;
  const people = (meal: MealSummaryDto) =>
    meal.guests
      ? `${meal.guests} ${meal.guests > 1 ? 'personnes' : 'personne'}`
      : (meal.customerName ?? 'Sans nom');
  return (
    <ul aria-label="À faire aujourd’hui">
      {[ready, bill].map(
        (meal) =>
          meal && (
            <li key={meal.orderId}>
              <Link
                href={`/espace/commandes/${meal.orderId}`}
                prefetch={false}
                className="block"
              >
                <TradeRow title={meal.name} detail={people(meal)}>
                  <span className="flex flex-col items-end gap-[3px]">
                    {tradeMoney(meal.remaining, currency)}
                    {meal.state === 'ready' ? (
                      <TradeTag tone="success">À servir</TradeTag>
                    ) : (
                      <TradeTag tone="warning">Veut payer</TradeTag>
                    )}
                  </span>
                </TradeRow>
              </Link>
            </li>
          ),
      )}
      {buy && (
        <li>
          <Link
            href={`/espace/produits/${buy.productId}`}
            prefetch={false}
            className="block"
          >
            <TradeRow
              title={buy.name}
              detail={
                buy.plates > 0
                  ? `Pour ${buy.plates} ${buy.plates > 1 ? 'plats' : 'plat'} encore`
                  : 'Il n’en reste plus'
              }
            >
              <TradeTag tone={buy.plates > 0 ? 'warning' : 'danger'}>
                Racheter
              </TradeTag>
            </TradeRow>
          </Link>
        </li>
      )}
    </ul>
  );
}
