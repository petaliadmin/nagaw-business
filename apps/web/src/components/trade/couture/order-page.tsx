import {
  formatAmount,
  isOpenOrder,
  type OrderDto,
  type WorkshopStep,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatContact, formatDateTime } from '@/lib/format';
import { orderPerson } from '@/lib/orders';
import { PAYMENT_LABELS, PROVIDER_LABELS } from '@/lib/sales/labels';
import { whatsappLink } from '@/lib/sales/ticket';
import {
  dayWord,
  fabricWords,
  fittingWords,
  hourWords,
  lateWords,
  workshopMessage,
} from '@/lib/workshop';
import { tradeMoney } from '../money';
import { TICKET_TILE, TradeNote, TradeRow, TradeTag } from '../parts';
import { OutfitArt } from './outfit';

const DONE: Record<WorkshopStep, string> = {
  measures: 'Revenue aux mesures',
  cutting: 'Tissu à la coupe',
  sewing: 'En couture',
  ready: 'Tenue prête',
};

/** A figure that leads somewhere: « 5 mesures ». */
function Tile({
  href,
  value,
  label,
  external = false,
}: {
  href: string;
  value: string;
  label: string;
  external?: boolean;
}) {
  const inside = (
    <>
      <b className="metier-title text-[1.25rem]">{value}</b>{' '}
      <span className="text-[0.875rem] font-semibold">{label}</span>
    </>
  );
  return external ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={TICKET_TILE}
    >
      {inside}
    </a>
  ) : (
    <Link href={href} prefetch={false} className={TICKET_TILE}>
      {inside}
    </Link>
  );
}

/** One order of a workshop (ADR-087): where it is, and what is left. */
export function WorkshopOrder({
  order,
  measures,
  orderCount,
  shopName,
  currency,
  timeZone,
  countryCode,
  today,
  trackingUrl,
  steps,
  children,
}: {
  order: OrderDto;
  /** How many measures it is sewn with; null when it has none. */
  measures: number | null;
  /** Orders of this customer, this one included; null when unknown. */
  orderCount: number | null;
  shopName: string;
  currency: string;
  timeZone: string;
  countryCode: string;
  today: string;
  /** The customer's own page, sent with the message; null: none. */
  trackingUrl: string | null;
  /** The four arrows and their gold button. */
  steps: ReactNode;
  /** Hand over, fitting, deposit, cancel. */
  children: ReactNode;
}) {
  const money = (value: number) => tradeMoney(value, currency);
  const person = orderPerson(order);
  const open = isOpenOrder(order.status);
  const { fitting } = order;
  const history = [...(order.history ?? [])].reverse();
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <h1 className="metier-title text-[1.5rem] md:text-[2.25rem]">
        Commande {order.number}
      </h1>
      {order.status === 'delivered' && order.saleId && (
        <Link href={`/espace/ventes/${order.saleId}`}>
          <TradeNote tone="success" icon="ok">
            Remise le {formatDateTime(order.deliveredAt!, timeZone)}. Voir le
            ticket.
          </TradeNote>
        </Link>
      )}
      {order.cancellation && (
        <TradeNote tone="danger" icon="cross">
          Annulée le {formatDateTime(order.cancellation.at, timeZone)} :{' '}
          {order.cancellation.reason}
        </TradeNote>
      )}
      {steps}
      <ul aria-label="Tenues">
        {order.lines.map((line, index) => (
          <li key={index}>
            <TradeRow
              lead={<OutfitArt color={line.fabric?.color} />}
              title={index === 0 ? person.name || 'Client effacé' : line.label}
              detail={[
                index === 0 && line.label,
                fabricWords(line, true),
                line.note,
              ]
                .filter(Boolean)
                .join(', ')}
            >
              {index === 0 && (
                <span className="flex flex-col items-end gap-[3px]">
                  {dayWord(order.dueOn, today)}
                  {order.late && order.step !== 'ready' ? (
                    <TradeTag tone="danger">
                      {lateWords(order.dueOn, today)} de retard
                    </TradeTag>
                  ) : (
                    open &&
                    fitting &&
                    order.step !== 'ready' && (
                      <TradeTag
                        tone={fitting.on <= today ? 'warning' : 'neutral'}
                      >
                        Essayage{' '}
                        {fitting.on === today && fitting.time
                          ? hourWords(fitting.time)
                          : dayWord(fitting.on, today).toLowerCase()}
                      </TradeTag>
                    )
                  )}
                </span>
              )}
            </TradeRow>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-3 gap-[8px]">
        {order.customer && (
          <>
            <Tile
              href={`/espace/mesures/${order.customer.id}`}
              value={measures === null ? 'Aucune' : String(measures)}
              label={measures !== null && measures > 1 ? 'mesures' : 'mesure'}
            />
            <Tile
              href={`/espace/clients/${order.customer.id}`}
              value={orderCount === null ? 'Client' : String(orderCount)}
              label={
                orderCount === null
                  ? 'sa fiche'
                  : `commande${orderCount > 1 ? 's' : ''}`
              }
            />
          </>
        )}
        <Tile
          external
          href={whatsappLink(
            workshopMessage(
              order,
              shopName,
              (value) => formatAmount(value, currency),
              today,
              trackingUrl,
            ),
            person.phone,
            countryCode,
          )}
          value="Prévenir"
          label="WhatsApp"
        />
      </div>
      <dl className="text-[1rem] leading-[28px]">
        {[
          ['Prix de la tenue', order.itemsTotal],
          ...(order.deliveryFee > 0
            ? ([['Livraison', order.deliveryFee]] as const)
            : []),
          ['Avance reçue', order.paid] as const,
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between">
            <dt>{label}</dt>
            <dd className="tabular-nums">{money(Number(value))}</dd>
          </div>
        ))}
        <div className="mt-[4px] flex justify-between border-t-2 border-ink pt-[4px] text-[1.3125rem] leading-[34px] font-bold">
          <dt>Reste à payer</dt>
          <dd className="tabular-nums">{money(order.remaining)}</dd>
        </div>
      </dl>
      {open && fitting && fitting.on > today && order.step !== 'ready' && (
        <TradeNote tone="neutral" icon="cal">
          Essayage {fittingWords(fitting, today)}.
        </TradeNote>
      )}
      {open && trackingUrl && (
        <a href={trackingUrl} target="_blank" rel="noopener noreferrer">
          <TradeNote tone="success" icon="send">
            {person.name || 'Le client'} peut suivre sa tenue : le lien part
            avec « Prévenir ». Voir sa page.
          </TradeNote>
        </a>
      )}
      <section aria-labelledby="follow">
        <h2 id="follow" className="text-[1.0625rem] font-bold">
          Suivi
        </h2>
        <ul>
          {history.map((event) => (
            <li key={`${event.step}-${event.at}`}>
              <TradeRow
                title={DONE[event.step]}
                detail={`${formatDateTime(event.at, timeZone)}, ${formatContact(event.by)}`}
              />
            </li>
          ))}
          {order.payments.map((payment) => (
            <li key={payment.id}>
              <TradeRow
                title={
                  payment.kind === 'refund' ? 'Avance rendue' : 'Avance reçue'
                }
                detail={`${formatDateTime(payment.createdAt, timeZone)}, ${
                  payment.provider
                    ? PROVIDER_LABELS[payment.provider]
                    : PAYMENT_LABELS[payment.method].toLowerCase()
                }`}
              >
                {payment.kind === 'refund' ? '−' : ''}
                {money(payment.amount)}
              </TradeRow>
            </li>
          ))}
          <li>
            <TradeRow
              title="Commande prise"
              detail={formatDateTime(order.createdAt, timeZone)}
            />
          </li>
        </ul>
      </section>
      {children}
    </div>
  );
}
