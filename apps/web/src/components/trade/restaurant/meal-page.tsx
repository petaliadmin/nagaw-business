import {
  isOpenOrder,
  mealStateOf,
  type OrderDto,
  type RestaurantSettingsDto,
  type TicketDto,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDateTime } from '@/lib/format';
import { orderPerson } from '@/lib/orders';
import { tradeMoney } from '../money';
import { TradeNote, TradeRow, TradeTag } from '../parts';
import { Since } from './clock';
import { DishTimer } from './dish-timer';
import { DishWords } from './kitchen';
import { RemoveLine, TicketButton } from './meal-forms';

const STEP_TAGS = {
  cooking: <TradeTag tone="warning">En cuisine</TradeTag>,
  ready: <TradeTag tone="success">Prêt</TradeTag>,
  served: <TradeTag tone="neutral">Servi</TradeTag>,
};

function Ticket({
  ticket,
  organizationId,
  now,
  canChange,
  canUndoCooked,
}: {
  ticket: TicketDto;
  organizationId: string;
  now: string;
  canChange: boolean;
  canUndoCooked: boolean;
}) {
  const removable = canChange && (ticket.step === 'cooking' || canUndoCooked);
  return (
    <li className="rounded-[20px] border-2 border-line">
      <div className="flex min-h-[44px] items-center justify-between gap-[10px] px-[14px] pt-[10px]">
        <span className="font-bold">
          Bon {ticket.position}
          <span className="font-normal text-ink-muted">
            , <Since from={ticket.sentAt} now={now} />
          </span>
        </span>
        {STEP_TAGS[ticket.step]}
      </div>
      <ul className="px-[14px] pb-[8px] text-[1.0625rem]">
        {ticket.lines.map((line, index) => (
          <li
            key={index}
            className="flex min-h-[44px] items-center justify-between gap-[10px]"
          >
            <DishWords line={line} />
            {removable && !line.removed && (
              <RemoveLine
                organizationId={organizationId}
                ticketId={ticket.id}
                line={index}
                dish={`${line.quantity} ${line.label.toLowerCase()}`}
              />
            )}
          </li>
        ))}
      </ul>
      {canChange && ticket.step === 'ready' && (
        <div className="px-[14px] pb-[12px]">
          <TicketButton
            organizationId={organizationId}
            ticketId={ticket.id}
            step="served"
            label={`Bon ${ticket.position} : servi`}
          >
            C’est servi
          </TicketButton>
        </div>
      )}
    </li>
  );
}

/** One meal (ADR-092): what the kitchen has, what they owe. */
export function MealPage({
  order,
  settings,
  organizationId,
  currency,
  timeZone,
  now,
  canChange,
  canUndoCooked,
  children,
}: {
  order: OrderDto;
  settings: RestaurantSettingsDto;
  organizationId: string;
  currency: string;
  timeZone: string;
  now: string;
  canChange: boolean;
  canUndoCooked: boolean;
  children: ReactNode;
}) {
  const meal = order.meal!;
  const open = isOpenOrder(order.status);
  const person = orderPerson(order);
  const money = (value: number) => tradeMoney(value, currency);
  const state = mealStateOf({
    billAskedAt: meal.billAskedAt,
    steps: meal.tickets.map((ticket) => ticket.step),
  });
  const cooking = meal.tickets.find((ticket) => ticket.step === 'cooking');
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <header className="flex items-start justify-between gap-[12px]">
        <div className="min-w-0">
          <h1 className="metier-title text-[1.75rem] md:text-[2.25rem]">
            {meal.name}
          </h1>
          <p className="text-ink-muted">
            {[
              meal.guests &&
                `${meal.guests} ${meal.guests > 1 ? 'personnes' : 'personne'}`,
              person.name,
              person.phone,
              order.number,
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
          {order.deliveryAddress && <p>{order.deliveryAddress}</p>}
        </div>
        {open && state === 'bill' && (
          <TradeTag tone="warning">Veut payer</TradeTag>
        )}
        {order.status === 'out_for_delivery' && (
          <TradeTag tone="warning">En route</TradeTag>
        )}
      </header>
      {order.status === 'delivered' && order.saleId && (
        <Link href={`/espace/ventes/${order.saleId}`}>
          <TradeNote tone="success" icon="ok">
            Payé le {formatDateTime(order.deliveredAt!, timeZone)}. Voir le
            ticket.
          </TradeNote>
        </Link>
      )}
      {order.cancellation && (
        <TradeNote tone="danger" icon="cross">
          Annulé le {formatDateTime(order.cancellation.at, timeZone)} :{' '}
          {order.cancellation.reason}
        </TradeNote>
      )}
      {cooking && order.status !== 'cancelled' && (
        <DishTimer
          ticket={cooking}
          warnMinutes={settings.warnMinutes}
          now={now}
        />
      )}
      <ul aria-label="Bons de cuisine" className="flex flex-col gap-[10px]">
        {meal.tickets.map((ticket) => (
          <Ticket
            key={ticket.id}
            ticket={ticket}
            organizationId={organizationId}
            now={now}
            canChange={open && canChange}
            canUndoCooked={canUndoCooked}
          />
        ))}
      </ul>
      <section aria-label="Addition">
        <h2 className="metier-title text-[1.3125rem]">Addition</h2>
        <ul>
          {order.lines.map((line, index) => (
            <li key={index}>
              <TradeRow
                title={line.label}
                detail={`${line.quantity} × ${money(line.unitPrice)}`}
              >
                {money(line.lineTotal)}
              </TradeRow>
            </li>
          ))}
        </ul>
        <dl className="pt-[10px] leading-[30px]">
          {order.deliveryFee > 0 && (
            <div className="flex justify-between">
              <dt>Livraison</dt>
              <dd className="tabular-nums">{money(order.deliveryFee)}</dd>
            </div>
          )}
          {order.paid > 0 && (
            <div className="flex justify-between">
              <dt>Déjà payé</dt>
              <dd className="tabular-nums">{money(order.paid)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t-2 border-ink pt-[6px] text-[1.3125rem] leading-[34px] font-bold">
            <dt>{open && order.paid > 0 ? 'Reste à payer' : 'Total'}</dt>
            <dd className="tabular-nums">
              {money(open ? order.remaining : order.total)}
            </dd>
          </div>
        </dl>
      </section>
      {children}
    </div>
  );
}
