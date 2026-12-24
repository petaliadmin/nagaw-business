import { formatQuantity, perUnit, type OrderDto } from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDateTime } from '@/lib/format';
import { orderPerson } from '@/lib/orders';
import { PAYMENT_LABELS } from '@/lib/sales/labels';
import { dayWord } from '@/lib/workshop';
import { tradeMoney } from '../money';
import {
  HexInitials,
  TICKET_TILE,
  TradeNote,
  TradeRow,
  TradeTag,
} from '../parts';
import { loadWords } from './delivery-bits';
import { WorksiteSteps } from './quote-page';

function Tile({
  href,
  value,
  label,
}: {
  href: string;
  value: string;
  label: string;
}) {
  return (
    <Link href={href} prefetch={false} className={TICKET_TILE}>
      <b className="metier-title text-[1.25rem]">{value}</b>{' '}
      <span className="text-[0.875rem] font-semibold">{label}</span>
    </Link>
  );
}

/** One worksite once accepted (ADR-090): what is owed, what is carried. */
export function WorksiteOrderPage({
  order,
  currency,
  timeZone,
  today,
  pastOrders,
  canInvoice,
  children,
}: {
  order: OrderDto;
  currency: string;
  timeZone: string;
  today: string;
  /** Orders of this customer already closed; null when unknown. */
  pastOrders: number | null;
  canInvoice: boolean;
  children: ReactNode;
}) {
  const money = (value: number) => tradeMoney(value, currency);
  const person = orderPerson(order);
  const deliveries = (order.deliveries ?? []).filter(
    (delivery) => delivery.status !== 'cancelled',
  );
  const quote = order.quote!;
  const paid = order.worksiteStep === 'paid';
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <h1 className="metier-title text-[1.5rem] md:text-[2.25rem]">
        Commande {order.number}
      </h1>
      {order.cancellation && (
        <TradeNote tone="danger" icon="cross">
          Annulée le {formatDateTime(order.cancellation.at, timeZone)} :{' '}
          {order.cancellation.reason}
        </TradeNote>
      )}
      {order.worksiteStep && <WorksiteSteps current={order.worksiteStep} />}
      {paid && order.saleId && (
        <Link href={`/espace/ventes/${order.saleId}`}>
          <TradeNote tone="success" icon="ok">
            Chantier livré et payé. Voir le ticket
            {canInvoice ? ', ou faire la facture' : ''}.
          </TradeNote>
        </Link>
      )}
      <TradeRow
        lead={<HexInitials name={person.name || '?'} owes={false} />}
        title={person.name || 'Client effacé'}
        detail={[quote.subject, order.deliveryAddress, order.deliveryLandmark]
          .filter(Boolean)
          .join(', ')}
      >
        {order.late && <TradeTag tone="danger">En retard</TradeTag>}
      </TradeRow>
      <div className="grid grid-cols-3 gap-[8px]">
        <Tile
          href={`/espace/factures/devis/${quote.id}`}
          value="Devis"
          label={quote.number}
        />
        <Tile
          href="/espace/livraisons"
          value={String(deliveries.length)}
          label={`livraison${deliveries.length > 1 ? 's' : ''}`}
        />
        {order.customer && (
          <Tile
            href={`/espace/clients/${order.customer.id}`}
            value={pastOrders === null ? 'Client' : String(pastOrders)}
            label={
              pastOrders === null
                ? 'sa fiche'
                : `terminée${pastOrders > 1 ? 's' : ''} avant`
            }
          />
        )}
      </div>
      <section aria-labelledby="livraisons">
        <h2 id="livraisons" className="text-[1.0625rem] font-bold">
          Livraisons
        </h2>
        {deliveries.length === 0 ? (
          <p className="py-[8px]">Rien n’est encore parti.</p>
        ) : (
          <ul>
            {deliveries.map((delivery) => (
              <li key={delivery.id}>
                <Link
                  href={`/espace/livraisons/${delivery.id}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={`Livraison ${delivery.number}`}
                    detail={loadWords(delivery)}
                  >
                    <span className="flex flex-col items-end gap-[3px]">
                      {dayWord(delivery.plannedOn, today)}
                      <TradeTag
                        tone={
                          delivery.status === 'delivered'
                            ? 'success'
                            : 'warning'
                        }
                      >
                        {delivery.status === 'delivered' ? 'Livré' : 'Prévue'}
                      </TradeTag>
                    </span>
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="articles">
        <h2 id="articles" className="text-[1.0625rem] font-bold">
          Articles
        </h2>
        <ul>
          {order.lines.map((line, index) => (
            <li key={index}>
              <TradeRow
                title={line.label}
                detail={
                  line.unit === 'prestation' && line.quantity === 1
                    ? undefined
                    : `${formatQuantity(line.quantity, line.unit)}, ${money(line.unitPrice)} ${perUnit(line.unit)}`
                }
              >
                {money(line.lineTotal)}
              </TradeRow>
            </li>
          ))}
        </ul>
      </section>
      <dl className="text-[1rem] leading-[28px]">
        {order.payments.map((payment) => (
          <div key={payment.id} className="flex justify-between">
            <dt>
              {payment.kind === 'refund' ? 'Acompte rendu' : 'Acompte reçu'},{' '}
              {PAYMENT_LABELS[payment.method].toLowerCase()}
            </dt>
            <dd className="tabular-nums">
              {payment.kind === 'refund' ? '−' : ''}
              {money(payment.amount)}
            </dd>
          </div>
        ))}
        {!paid && order.payments.length > 0 && (
          <div className="flex justify-between">
            <dt>Reste à payer</dt>
            <dd className="tabular-nums">{money(order.remaining)}</dd>
          </div>
        )}
        <div className="mt-[4px] flex justify-between border-t-2 border-ink pt-[4px] text-[1.3125rem] leading-[34px] font-bold">
          <dt>Total</dt>
          <dd className="tabular-nums">{money(order.total)}</dd>
        </div>
      </dl>
      {children}
    </div>
  );
}
