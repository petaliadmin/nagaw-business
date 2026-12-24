import {
  formatQuantity,
  perUnit,
  WORKSITE_STEP_LABELS,
  WORKSITE_STEPS,
  type QuoteDto,
  type WorksiteStep,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatCalendarDate } from '@/lib/format';
import { tradeMoney } from '../money';
import { HexInitials, TradeNote, TradeRow } from '../parts';
import { StepArrows } from '../step-arrows';

/** Devis, Accepté, Livré, Payé: said, never touched. */
export function WorksiteSteps({ current }: { current: WorksiteStep }) {
  return (
    <StepArrows
      organizationId=""
      orderId=""
      label="Étapes du chantier"
      steps={WORKSITE_STEPS.map((value) => ({
        value,
        label: WORKSITE_STEP_LABELS[value],
      }))}
      current={current}
      action={null}
    />
  );
}

/** One quote of a hardware shop (ADR-090), in the shape of its order. */
export function HardwareQuote({
  quote,
  currency,
  badge,
  children,
}: {
  quote: QuoteDto;
  currency: string;
  badge: ReactNode;
  children: ReactNode;
}) {
  const money = (value: number) => tradeMoney(value, currency);
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <div className="flex flex-wrap items-center gap-[10px]">
        <h1 className="metier-title text-[1.5rem] md:text-[2.25rem]">
          Devis {quote.number}
        </h1>
        {badge}
      </div>
      {!quote.order && quote.status !== 'refused' && (
        <WorksiteSteps current="quote" />
      )}
      {quote.order && (
        <Link href={`/espace/commandes/${quote.order.id}`}>
          <TradeNote tone="success" icon="ok">
            Accepté : c’est la commande {quote.order.number}. Voir où elle en
            est.
          </TradeNote>
        </Link>
      )}
      {quote.invoice && (
        <Link href={`/espace/factures/${quote.invoice.id}`}>
          <TradeNote tone="success" icon="doc">
            Facturé : voir la facture {quote.invoice.number ?? '(brouillon)'}.
          </TradeNote>
        </Link>
      )}
      {quote.expired && (
        <TradeNote tone="warning" icon="clock">
          Ce devis n’est plus valable depuis le{' '}
          {formatCalendarDate(quote.validUntil)}. Vérifiez les prix avant
          d’accepter.
        </TradeNote>
      )}
      <Link href={`/espace/clients/${quote.customer.id}`} className="block">
        <TradeRow
          lead={<HexInitials name={quote.customer.name} owes={false} />}
          title={quote.customer.name}
          detail={quote.subject || quote.customer.phone}
        >
          {formatCalendarDate(quote.issueDate)}
        </TradeRow>
      </Link>
      <ul aria-label="Articles du devis">
        {quote.lines.map((line, index) => (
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
      <dl className="text-[1rem] leading-[28px]">
        {quote.totals.discount > 0 && (
          <div className="flex justify-between">
            <dt>Remise</dt>
            <dd className="tabular-nums">−{money(quote.totals.discount)}</dd>
          </div>
        )}
        {quote.totals.taxTotal > 0 && (
          <div className="flex justify-between">
            <dt>Dont TVA</dt>
            <dd className="tabular-nums">{money(quote.totals.taxTotal)}</dd>
          </div>
        )}
        <div className="mt-[4px] flex justify-between border-t-2 border-ink pt-[4px] text-[1.3125rem] leading-[34px] font-bold">
          <dt>Total</dt>
          <dd className="tabular-nums">{money(quote.totals.total)}</dd>
        </div>
      </dl>
      {quote.notes && (
        <p className="whitespace-pre-line text-ink-muted">{quote.notes}</p>
      )}
      {children}
    </div>
  );
}
