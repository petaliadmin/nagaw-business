import type { SaleDto } from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatContact, formatDateTime } from '@/lib/format';
import { ticketLabel } from '@/lib/sales/ticket';
import { lineWords, paidSentence } from '@/lib/sales/ticket-words';
import { tradeMoney } from '../money';
import {
  BigAmount,
  PAGE_ACTION,
  PageAction,
  TICKET_TILE,
  TradeNote,
  TradeRow,
} from '../parts';
import { PrintTile } from '../print-tile';
import { TradeIcon } from '../trade-icon';

/** One sale of a trade (ADR-085): the same words as its ticket. */
export function SalePage({
  sale,
  currency,
  timeZone,
  whatsapp,
  notices,
  files,
  paper,
  canSell,
  children,
}: {
  sale: SaleDto;
  currency: string;
  timeZone: string;
  /** The ticket, ready to send. */
  whatsapp: string;
  /** Cancelled, price or stock to check. */
  notices: ReactNode;
  /** The ticket as a photo or a PDF. */
  files: ReactNode;
  /** What the printer gives; never on screen. */
  paper: ReactNode;
  canSell: boolean;
  /** Invoice and cancellation. */
  children: ReactNode;
}) {
  const money = (value: number) => tradeMoney(value, currency);
  const cancelled = sale.status === 'cancelled';
  return (
    <>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-[14px] print:hidden">
        <div>
          <h1 className="text-[1rem] leading-[1.25] font-semibold">
            Ticket {ticketLabel(sale)}
          </h1>
          <div className={cancelled ? 'text-ink-muted line-through' : ''}>
            <BigAmount>{money(sale.total)}</BigAmount>
          </div>
          <p className="text-[1rem] text-ink-muted">
            {formatDateTime(sale.occurredAt, timeZone)}, par{' '}
            {formatContact(sale.seller.email)}
          </p>
        </div>
        {notices}
        {!cancelled && (
          <TradeNote
            tone={
              sale.payments.some((payment) => payment.method === 'credit')
                ? 'warning'
                : 'success'
            }
            icon={
              sale.payments.some((payment) => payment.method === 'credit')
                ? 'book'
                : 'ok'
            }
          >
            {paidSentence(sale, money)}
          </TradeNote>
        )}
        <ul aria-label="Articles vendus">
          {sale.lines.map((line) => (
            <li key={line.position}>
              <TradeRow {...lineWords(line, money)}>
                {money(line.lineTotal)}
              </TradeRow>
            </li>
          ))}
          {sale.discount > 0 && (
            <li>
              <TradeRow title="Remise">−{money(sale.discount)}</TradeRow>
            </li>
          )}
          {sale.taxTotal > 0 && (
            <li>
              <TradeRow title="Dont taxes">{money(sale.taxTotal)}</TradeRow>
            </li>
          )}
          {sale.customer && (
            <li>
              <Link href={`/espace/clients/${sale.customer.id}`}>
                <TradeRow title={sale.customer.name} detail="Client">
                  <span className="text-trade-link">Voir</span>
                </TradeRow>
              </Link>
            </li>
          )}
        </ul>
        <div
          role="group"
          aria-label="Le ticket"
          className="grid grid-cols-2 gap-[8px]"
        >
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className={TICKET_TILE}
          >
            <b className="metier-title text-[1.25rem]">WhatsApp</b>{' '}
            <span className="text-[0.875rem] font-semibold">
              Envoyer le ticket
            </span>
          </a>
          <PrintTile />
        </div>
        <details>
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center text-[1rem] font-bold text-trade-link [&::-webkit-details-marker]:hidden">
            Envoyer en photo ou en PDF
          </summary>
          {files}
        </details>
        {children}
        {canSell && (
          <PageAction>
            <Link href="/caisse" prefetch={false} className={PAGE_ACTION}>
              <TradeIcon name="till" stroke={2.6} />
              Nouvelle vente
            </Link>
          </PageAction>
        )}
      </div>
      <div className="hidden print:block">{paper}</div>
    </>
  );
}
