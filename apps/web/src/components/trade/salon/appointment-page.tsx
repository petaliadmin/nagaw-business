import {
  DEFAULT_DURATION,
  durationText,
  loyaltyCard,
  SHADES,
  type AppointmentShareDto,
  type CustomerVisitsDto,
  type OrderDto,
  type SalonSettingsDto,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDateTime } from '@/lib/format';
import { orderPerson } from '@/lib/orders';
import { longDay, servicesWords, slotWords } from '@/lib/salon';
import { PAYMENT_LABELS } from '@/lib/sales/labels';
import { tradeMoney } from '../money';
import {
  ActionRoom,
  HexInitials,
  TICKET_TILE,
  TradeNote,
  TradeRow,
} from '../parts';
import { ShadeDot } from './shades';

function Total({
  rows,
  label,
  value,
}: {
  rows: [string, string][];
  label: string;
  value: string;
}) {
  return (
    <dl className="text-[1rem] leading-[28px]">
      {rows.map(([name, amount]) => (
        <div key={name} className="flex justify-between">
          <dt>{name}</dt>
          <dd className="tabular-nums">{amount}</dd>
        </div>
      ))}
      <div className="mt-[4px] flex justify-between border-t-2 border-ink pt-[4px] text-[1.3125rem] leading-[34px] font-bold">
        <dt>{label}</dt>
        <dd className="tabular-nums">{value}</dd>
      </div>
    </dl>
  );
}

/** One appointment (ADR-089): from the hour noted to the money shared. */
export function Appointment({
  order,
  visits,
  share,
  settings,
  currency,
  timeZone,
  steps,
  nextVisit,
  children,
}: {
  order: OrderDto;
  /** Null for who may not read the customers. */
  visits: CustomerVisitsDto | null;
  /** Null: nobody's share, or not for this role. */
  share: AppointmentShareDto | null;
  settings: SalonSettingsDto;
  currency: string;
  timeZone: string;
  steps: ReactNode;
  /** Once paid: when to come back. */
  nextVisit: ReactNode;
  children: ReactNode;
}) {
  const money = (value: number) => tradeMoney(value, currency);
  const person = orderPerson(order);
  const paid = order.salonStep === 'paid';
  const minutes = order.durationMinutes ?? DEFAULT_DURATION;
  // This visit counts once it is paid; before, it is the next one.
  const visit = visits
    ? visits.visits + (paid || visits.lastVisitOn === order.dueOn ? 0 : 1)
    : 0;
  const rewarded =
    visits !== null &&
    order.salonStep !== null &&
    settings.loyaltyVisits !== null &&
    loyaltyCard(visit, settings.loyaltyVisits).rewarded;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <h1 className="metier-title text-[1.5rem] md:text-[2.25rem]">
        {person.name || 'Cliente effacée'}
      </h1>
      {order.cancellation && (
        <TradeNote tone="danger" icon="cross">
          Annulé le {formatDateTime(order.cancellation.at, timeZone)} :{' '}
          {order.cancellation.reason}
        </TradeNote>
      )}
      {paid && order.saleId && (
        <Link href={`/espace/ventes/${order.saleId}`}>
          <TradeNote tone="success" icon="ok">
            Rendez-vous payé : {money(order.total)}. Voir le ticket.
          </TradeNote>
        </Link>
      )}
      {steps}
      <div>
        <TradeRow
          lead={<HexInitials name={person.name || '?'} owes={false} />}
          title={
            <>
              {order.dueTime ? slotWords(order.dueTime, minutes) : 'Sans heure'}
              {order.staff && `, avec ${order.staff.name}`}
            </>
          }
          detail={`${longDay(order.dueOn)}, ${servicesWords(order).toLowerCase()}`}
        >
          {durationText(minutes)}
        </TradeRow>
      </div>
      {rewarded && (
        <TradeNote tone="warning" icon="star">
          C’est sa {visit}e visite, sa carte est pleine
          {settings.loyaltyReward && ` : ${settings.loyaltyReward}`}.
        </TradeNote>
      )}
      {paid && share && (
        <section aria-labelledby="partage">
          <h2 id="partage" className="text-[1.0625rem] font-bold">
            Partage
          </h2>
          <TradeRow
            title={`Commission de ${share.name}`}
            detail={`${String(share.basisPoints / 100).replace('.', ',')} % des prestations, ${money(share.services)}`}
          >
            {money(share.commission)}
          </TradeRow>
          <TradeRow
            title="Pour le salon"
            detail={
              share.services < order.itemsTotal
                ? 'Prestations et produits'
                : 'Prestations'
            }
          >
            {money(share.salon)}
          </TradeRow>
        </section>
      )}
      {nextVisit}
      <div className="grid grid-cols-3 gap-[8px]">
        {visits && (
          <>
            <Link
              href={`/espace/clients/${visits.customer.id}`}
              prefetch={false}
              className={TICKET_TILE}
            >
              <b className="metier-title text-[1.25rem]">{visits.visits}</b>{' '}
              <span className="text-[0.875rem] font-semibold">
                visite{visits.visits > 1 ? 's' : ''}
              </span>
            </Link>
            <div className={TICKET_TILE}>
              <b className="metier-title text-[1.25rem]">
                {visits.usualWeeks ? `${visits.usualWeeks} sem.` : 'Nouvelle'}
              </b>{' '}
              <span className="text-[0.875rem] font-semibold">
                {visits.usualWeeks ? 'entre deux' : 'cliente'}
              </span>
            </div>
          </>
        )}
        <a href="#photos" className={TICKET_TILE}>
          <b className="metier-title text-[1.25rem]">
            {order.photos?.length ?? 0}
          </b>{' '}
          <span className="text-[0.875rem] font-semibold">
            photo{(order.photos?.length ?? 0) > 1 ? 's' : ''}
          </span>
        </a>
      </div>
      <section aria-labelledby="prestations">
        <h2 id="prestations" className="text-[1.0625rem] font-bold">
          Prestations
        </h2>
        <ul>
          {order.lines.map((line, index) => (
            <li key={index}>
              <TradeRow
                lead={line.shade && <ShadeDot shade={line.shade} />}
                title={`${line.label}${line.quantity === 1 ? '' : ` × ${String(line.quantity).replace('.', ',')}`}`}
                detail={[
                  line.service === false
                    ? 'Produit vendu'
                    : order.staff
                      ? `Avec ${order.staff.name}`
                      : 'Prestation',
                  line.shade && `teinte ${SHADES[line.shade].toLowerCase()}`,
                  line.note,
                ]
                  .filter(Boolean)
                  .join(', ')}
              >
                {money(line.lineTotal)}
              </TradeRow>
            </li>
          ))}
        </ul>
      </section>
      {visits?.lastShade && !order.lines.some((line) => line.shade) && (
        <TradeNote tone="neutral" icon="clock">
          Dernière teinte : {SHADES[visits.lastShade.shade]}, le{' '}
          {longDay(visits.lastShade.on).toLowerCase()}.
        </TradeNote>
      )}
      {order.note && (
        <TradeNote tone="neutral" icon="people">
          {order.note}
        </TradeNote>
      )}
      <Total
        rows={
          order.payments.length > 0
            ? [
                ['Total', money(order.total)],
                ...order.payments.map((payment): [string, string] => [
                  `${payment.kind === 'refund' ? 'Avance rendue' : 'Avance reçue'}, ${PAYMENT_LABELS[payment.method].toLowerCase()}`,
                  `${payment.kind === 'refund' ? '' : '−'}${money(payment.amount)}`,
                ]),
              ]
            : []
        }
        label={paid || order.payments.length === 0 ? 'Total' : 'Reste à payer'}
        value={money(
          paid || order.payments.length === 0 ? order.total : order.remaining,
        )}
      />
      {children}
      {nextVisit && <ActionRoom />}
    </div>
  );
}
