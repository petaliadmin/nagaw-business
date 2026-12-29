import { mealStateOf, type OrderDto } from '@nagaw/shared';
import Link from 'next/link';
import { orderPerson } from '@/lib/orders';
import { TradePageTitle } from '../page-title';
import {
  ChipLink,
  ChipRow,
  PAGE_ACTION,
  PageAction,
  TradeRow,
  TradeTag,
} from '../parts';
import { TradeIcon } from '../trade-icon';
import { MEAL_TAGS } from './floor';

function StateTag({ order }: { order: OrderDto }) {
  if (order.status === 'cancelled')
    return <TradeTag tone="danger">Annulé</TradeTag>;
  if (order.status === 'delivered')
    return <TradeTag tone="success">Payé</TradeTag>;
  if (order.status === 'out_for_delivery')
    return <TradeTag tone="warning">En route</TradeTag>;
  return MEAL_TAGS[
    mealStateOf({
      billAskedAt: order.meal!.billAskedAt,
      steps: order.meal!.tickets.map((ticket) => ticket.step),
    })
  ];
}

/** « Commandes » of a restaurant: every meal, at a table or not. */
export function MealsList({
  orders,
  done,
  money,
  canTake,
}: {
  orders: OrderDto[];
  done: boolean;
  money: (value: number) => string;
  canTake: boolean;
}) {
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Commandes</TradePageTitle>
      <ChipRow label="Commandes">
        <ChipLink href="/espace/commandes" chosen={!done}>
          En cours
        </ChipLink>
        <ChipLink href="/espace/commandes?vue=terminees" chosen={done}>
          Payées et annulées
        </ChipLink>
      </ChipRow>
      {orders.length === 0 ? (
        <p>{done ? 'Rien pour l’instant.' : 'Aucune commande en cours.'}</p>
      ) : (
        <ul aria-label={done ? 'Payées et annulées' : 'En cours'}>
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/espace/commandes/${order.id}`}
                prefetch={false}
                className="block"
              >
                <TradeRow
                  title={order.meal?.name ?? `Commande ${order.number}`}
                  detail={
                    orderPerson(order).name ||
                    order.lines
                      .map((line) => `${line.quantity} ${line.label}`)
                      .join(', ')
                  }
                >
                  <span className="flex flex-col items-end gap-[3px]">
                    {money(order.total)}
                    {order.meal && <StateTag order={order} />}
                    {order.status === 'to_confirm' && (
                      <TradeTag tone="warning">À confirmer</TradeTag>
                    )}
                  </span>
                </TradeRow>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {canTake && !done && (
        <PageAction>
          <Link href="/espace/salle" className={PAGE_ACTION}>
            <TradeIcon name="table" stroke={2.6} />
            Ouvrir la salle
          </Link>
        </PageAction>
      )}
    </div>
  );
}
