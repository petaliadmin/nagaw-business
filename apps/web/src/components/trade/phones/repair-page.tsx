import {
  formatAmount,
  imeiEnd,
  isOpenOrder,
  isPriced,
  LABOUR_LINE,
  REPAIR_ACCESSORIES,
  type OrderDto,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDateTime } from '@/lib/format';
import { orderPerson } from '@/lib/orders';
import { whatsappLink } from '@/lib/sales/ticket';
import { repairMessage } from '@/lib/telephony';
import { dayWord, hourWords, lateWords } from '@/lib/workshop';
import { tradeMoney } from '../money';
import { TICKET_TILE, TradeNote, TradeRow, TradeTag } from '../parts';
import { PhoneArt } from './phone-art';

/** « Demain 17 h », or how late it is. */
export function DueTag({ order, today }: { order: OrderDto; today: string }) {
  if (order.late && order.repair?.step !== 'ready')
    return (
      <TradeTag tone="danger">
        {lateWords(order.dueOn, today)} de retard
      </TradeTag>
    );
  return (
    <TradeTag tone="neutral">
      {dayWord(order.dueOn, today)}
      {order.dueTime ? ` ${hourWords(order.dueTime)}` : ''}
    </TradeTag>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <>
      <b className="metier-title text-[1.25rem]">{value}</b>{' '}
      <span className="text-[0.875rem] font-semibold">{label}</span>
    </>
  );
}

/** One repair (ADR-091): the phone, its price, what the customer said. */
export function RepairPage({
  order,
  shopName,
  currency,
  timeZone,
  countryCode,
  today,
  trackingUrl,
  handset,
  steps,
  children,
}: {
  order: OrderDto;
  shopName: string;
  currency: string;
  timeZone: string;
  countryCode: string;
  today: string;
  trackingUrl: string | null;
  /** The phone, when the shop sold it: is it still guaranteed? */
  handset: { id: string; guaranteed: boolean } | null;
  steps: ReactNode;
  children: ReactNode;
}) {
  const repair = order.repair!;
  const money = (value: number) => tradeMoney(value, currency);
  const person = orderPerson(order);
  const open = isOpenOrder(order.status);
  const priced = isPriced(order);
  const photos = order.photos?.length ?? 0;
  const { accessories } = repair;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <h1 className="metier-title text-[1.5rem] md:text-[2.25rem]">
        Réparation {order.number}
      </h1>
      {order.status === 'delivered' && order.saleId && (
        <Link href={`/espace/ventes/${order.saleId}`}>
          <TradeNote tone="success" icon="ok">
            Rendu le {formatDateTime(order.deliveredAt!, timeZone)}. Voir le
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
      <div className="flex items-center gap-[14px]">
        <PhoneArt />
        <div className="min-w-0 flex-1">
          <p className="text-[1.0625rem] font-bold break-words">
            {order.customer ? (
              <Link
                href={`/espace/clients/${order.customer.id}`}
                className="underline underline-offset-4"
              >
                {person.name}
              </Link>
            ) : (
              person.name || 'Client effacé'
            )}
          </p>
          <p className="leading-[1.35] break-words text-ink-muted">
            {repair.device}
            {repair.problem && (
              <>
                <br />
                {repair.problem}
              </>
            )}
            {repair.imei && (
              <>
                <br />
                IMEI finit par {imeiEnd(repair.imei)}
              </>
            )}
          </p>
        </div>
        {open && <DueTag order={order} today={today} />}
      </div>
      <div className="grid grid-cols-3 gap-[8px]">
        <a href="#photos" className={TICKET_TILE}>
          <Figure
            value={String(photos)}
            label={photos > 1 ? 'photos' : 'photo'}
          />
        </a>
        <a href="#fiche" className={TICKET_TILE}>
          <Figure
            value={String(accessories.length)}
            label={accessories.length > 1 ? 'accessoires' : 'accessoire'}
          />
        </a>
        <a href="#fiche" className={TICKET_TILE}>
          <Figure
            value={
              repair.backup === null ? 'À voir' : repair.backup ? 'Oui' : 'Non'
            }
            label="sauvegarde"
          />
        </a>
      </div>
      {accessories.length > 0 && (
        <p className="text-ink-muted">
          Laissé avec :{' '}
          {accessories
            .map((key) => REPAIR_ACCESSORIES[key].toLowerCase())
            .join(', ')}
          .
        </p>
      )}
      {handset && (
        <Link href={`/espace/telephones/${handset.id}`}>
          <TradeNote
            tone={handset.guaranteed ? 'success' : 'neutral'}
            icon="shield"
          >
            Vendu par vous,{' '}
            {handset.guaranteed ? 'encore sous garantie' : 'garantie finie'}.
            Voir son passeport.
          </TradeNote>
        </Link>
      )}
      <div>
        <ul aria-label="Pièces et travail">
          {order.lines.map((line, index) => (
            <li key={index}>
              <TradeRow
                title={line.label}
                detail={
                  line.priceToSet
                    ? 'Le prix vient après le diagnostic'
                    : [
                        line.note,
                        line.label !== LABOUR_LINE &&
                          repair.technician &&
                          `${line.note ? 'par' : 'Par'} ${repair.technician}`,
                      ]
                        .filter(Boolean)
                        .join(', ')
                }
              >
                {line.priceToSet
                  ? 'À donner'
                  : repair.underWarranty
                    ? 'Garantie'
                    : money(line.lineTotal)}
              </TradeRow>
            </li>
          ))}
        </ul>
        <dl className="pt-[10px] text-[1rem] leading-[30px]">
          {order.paid > 0 && (
            <div className="flex justify-between">
              <dt>{open ? 'Acompte reçu' : 'Acompte'}</dt>
              <dd className="tabular-nums">{money(order.paid)}</dd>
            </div>
          )}
          {priced && (
            <div className="flex justify-between border-t-2 border-ink pt-[6px] text-[1.3125rem] leading-[34px] font-bold">
              <dt>{open ? 'Reste à payer' : 'Total'}</dt>
              <dd className="tabular-nums">
                {money(open ? order.remaining : order.total)}
              </dd>
            </div>
          )}
        </dl>
      </div>
      {repair.accepted ? (
        <TradeNote tone="success" icon="ok">
          {person.name.split(' ')[0]} a accepté le prix{' '}
          {repair.accepted.by === 'link' ? 'par son lien' : 'devant vous'},{' '}
          {formatDateTime(repair.accepted.at, timeZone)}.
        </TradeNote>
      ) : (
        open &&
        priced &&
        order.total > 0 && (
          <TradeNote tone="warning" icon="clock">
            {person.name.split(' ')[0]} n’a pas encore accepté ce prix.
          </TradeNote>
        )
      )}
      {open && (
        <a
          href={whatsappLink(
            repairMessage(
              order,
              shopName,
              (value) => formatAmount(value, currency),
              trackingUrl,
            ),
            person.phone,
            countryCode,
          )}
          target="_blank"
          rel="noopener noreferrer"
          className={TICKET_TILE}
        >
          <Figure
            value={
              repair.step === 'ready'
                ? 'Prévenir'
                : priced && !repair.accepted && order.total > 0
                  ? 'Envoyer le prix'
                  : 'Donner des nouvelles'
            }
            label="Sur WhatsApp, avec son lien"
          />
        </a>
      )}
      {open && (
        <TradeNote tone="neutral" icon="shield">
          Ne notez jamais le code du téléphone ici.
        </TradeNote>
      )}
      {children}
    </div>
  );
}
