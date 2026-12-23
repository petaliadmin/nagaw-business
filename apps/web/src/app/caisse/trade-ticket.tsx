'use client';

import {
  describeSaleLine,
  formatAmount,
  perUnit,
  UNITS,
  type ProductDto,
  type SaleDto,
  type SaleLineDto,
} from '@nagaw/shared';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import {
  ActionBar,
  TRADE_ACTION,
  TradeNote,
  TradeRow,
} from '@/components/trade/parts';
import { tradeMoney } from '@/components/trade/money';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { TICKET_ACTIONS } from '@/components/ui/ticket-action';
import { formatQuantity } from '@/lib/catalog/labels';
import type { LocalTicket, ShopSnapshot } from '@/lib/offline/store';
import { PROVIDER_LABELS } from '@/lib/sales/labels';
import { receiptFileName } from '@/lib/sales/receipt-file';
import { ticketLabel, ticketText, whatsappLink } from '@/lib/sales/ticket';
import { TicketPaper } from './local-ticket';
import { ShareReceipt } from './share-receipt';
import { BigAmount } from './trade-checkout';

const TILE =
  'flex min-h-[60px] flex-col justify-center rounded-[18px] bg-trade-tile px-[11px] py-[9px] text-left hover:bg-trade-card';

/** « Payé en espèces, 1 400 F rendus. », in one sentence. */
export function paidSentence(
  sale: Pick<SaleDto, 'payments' | 'changeGiven' | 'customer'>,
  money: (value: number) => string,
): string {
  const [first] = sale.payments;
  if (!first || sale.payments.length > 1) return 'Payé avec plusieurs moyens.';
  if (first.method === 'credit')
    return sale.customer
      ? `À crédit : ${sale.customer.name} doit ${money(first.amount)}.`
      : `À crédit : ${money(first.amount)} à recevoir.`;
  if (first.method === 'card') return 'Payé par carte.';
  if (first.method === 'mobile_money')
    return first.provider && first.provider !== 'other'
      ? `Payé avec ${PROVIDER_LABELS[first.provider]}.`
      : 'Payé par Mobile money.';
  return sale.changeGiven
    ? `Payé en espèces, ${money(sale.changeGiven)} rendus.`
    : 'Payé en espèces.';
}

/**
 * « 2 × Riz 5 kg », « 3 000 F le sac » for pieces; what is weighed, cut or
 * sold in another unit keeps the words of the paper ticket.
 */
export function lineWords(
  line: SaleLineDto,
  money: (value: number) => string,
): { title: string; detail: string | null } {
  if (
    line.unitLabel ||
    line.priceBasis === 'stock' ||
    UNITS[line.unit].decimals ||
    line.lineTotal !== line.listTotal
  )
    return { title: line.label, detail: describeSaleLine(line, money) };
  return {
    title: `${line.quantity} × ${line.label}`,
    detail:
      line.quantity > 1
        ? `${money(line.unitPrice)} ${perUnit(line.unit)}`
        : null,
  };
}

/** « Vente enregistrée » (ADR-085): the proof, then the ticket to give. */
export function TradeTicket({
  ticket,
  sale,
  shop,
  low,
  justSold,
  canAddProducts,
  onNext,
}: {
  ticket: LocalTicket;
  sale: SaleDto;
  shop: ShopSnapshot['shop'];
  /** Products of this sale that run low now. */
  low: ProductDto[];
  justSold: boolean;
  /** Catalogue managers: what was typed may become a product (ADR-069). */
  canAddProducts: boolean;
  onNext: () => void;
}) {
  const money = (value: number) => tradeMoney(value, shop.currency);
  const label = ticketLabel(sale);
  const text = ticketText(sale, {
    name: shop.name,
    currency: shop.currency,
    timeZone: shop.timeZone,
  });
  // « Valider la vente » is gone: the confirmation takes the focus, so that
  // it is read at once (WCAG 2.4.3).
  const confirmation = useRef<HTMLDivElement>(null);
  useEffect(() => {
    confirmation.current?.focus();
  }, []);
  const typed = canAddProducts
    ? ticket.sale.lines.filter(
        (line, index, all) =>
          line.typed &&
          all.findIndex(
            (other) => other.label.toLowerCase() === line.label.toLowerCase(),
          ) === index,
      )
    : [];
  const next = (
    <button type="button" onClick={onNext} className={TRADE_ACTION}>
      <TradeIcon name="till" stroke={2.6} />
      Nouvelle vente
    </button>
  );
  return (
    <>
      <style>
        {'@media print { @page { size: 58mm auto; margin: 2mm; } }'}
      </style>
      <div className="flex flex-col gap-[14px] print:hidden">
        <div
          ref={confirmation}
          tabIndex={-1}
          role="status"
          className="focus:outline-none"
        >
          {ticket.status === 'rejected' ? (
            <Alert tone="error">
              Vente refusée par le serveur : {ticket.reason}. Elle reste gardée
              sur ce téléphone.
            </Alert>
          ) : ticket.status === 'pending' ? (
            <TradeNote tone="warning" icon="clock">
              Vente gardée sur ce téléphone, pas encore reçue en ligne. Elle
              partira toute seule, ne la refaites pas.
            </TradeNote>
          ) : (
            <TradeNote tone="success" icon="ok">
              {paidSentence(sale, money)}
            </TradeNote>
          )}
        </div>
        <div>
          <p className="text-[1rem] leading-[1.25] font-semibold">
            Ticket {label}
          </p>
          <BigAmount>{money(sale.total)}</BigAmount>
        </div>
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
        </ul>
        <div
          role="group"
          aria-label="Le ticket"
          className="grid grid-cols-2 gap-[8px]"
        >
          <a
            href={whatsappLink(
              text,
              sale.customer?.phone,
              shop.phoneCountryCode,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className={TILE}
          >
            <b className="metier-title text-[1.25rem]">WhatsApp</b>{' '}
            <span className="text-[0.875rem] font-semibold">
              Envoyer le ticket
            </span>
          </a>
          <button type="button" onClick={() => window.print()} className={TILE}>
            <b className="metier-title text-[1.25rem]">Imprimer</b>{' '}
            <span className="text-[0.875rem] font-semibold">Ticket papier</span>
          </button>
        </div>
        {justSold && low.length > 0 && (
          <TradeNote tone="warning" icon="cart">
            {low
              .slice(0, 3)
              .map((product) =>
                product.stockLevel === 'out'
                  ? `${product.name} : il n’en reste plus.`
                  : `${product.name} : il reste ${formatQuantity(product.stockQuantity, product.unit)}.`,
              )
              .join(' ')}{' '}
            Pensez à en racheter.
          </TradeNote>
        )}
        {justSold &&
          typed.map((line) => (
            <Link
              key={line.label}
              href={`/espace/produits/nouveau?${new URLSearchParams({
                nom: line.label,
                prix: String(Math.round(line.lineTotal / line.quantity)),
              })}`}
              className="flex min-h-[44px] items-center text-[1rem] font-bold text-trade-link"
            >
              Ajouter « {line.label} » à vos produits
            </Link>
          ))}
        <details>
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center text-[1rem] font-bold text-trade-link [&::-webkit-details-marker]:hidden">
            Envoyer en photo ou en PDF
          </summary>
          <div className={TICKET_ACTIONS}>
            <ShareReceipt text={text} fileName={receiptFileName(label)} />
          </div>
        </details>
        <div className="hidden lg:block">{next}</div>
      </div>
      <TicketPaper
        printOnly
        sale={sale}
        shop={shop}
        money={(value) => formatAmount(value, shop.currency)}
      />
      <ActionBar>{next}</ActionBar>
    </>
  );
}
