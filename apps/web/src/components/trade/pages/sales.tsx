import {
  monthLabel,
  PAYMENT_METHODS,
  previousMonth,
  type PaymentMethod,
  type SaleListItemDto,
  type SalesDaySummaryDto,
} from '@nagaw/shared';
import Link from 'next/link';
import { SharePdfButton } from '@/app/espace/factures/document-actions';
import { CONTROL } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { Pagination } from '@/components/ui/pagination';
import type { ApiResult } from '@/lib/api/call-api';
import { formatContact, formatDateTime } from '@/lib/format';
import { ticketLabel } from '@/lib/sales/ticket';
import { tradeMoney } from '../money';
import { TradePageTitle } from '../page-title';
import {
  BigAmount,
  ChipLink,
  ChipRow,
  PAGE_ACTION,
  PageAction,
  TradeRow,
  TradeStat,
  TradeTag,
} from '../parts';
import { TradeIcon, type TradeIconName } from '../trade-icon';

const METHODS: Record<PaymentMethod, { label: string; icon: TradeIconName }> = {
  cash: { label: 'Espèces', icon: 'cash' },
  mobile_money: { label: 'Mobile money', icon: 'phone' },
  card: { label: 'Carte', icon: 'doc' },
  credit: { label: 'À crédit', icon: 'book' },
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The day or the month shown, and the ones a touch away. */
export interface SalesPeriod {
  today: string;
  yesterday: string;
  day: string;
  thisMonth: string;
  /** A whole month, or null for a day. */
  month: string | null;
  everyDay: boolean;
  /** « aujourd’hui », « en décembre 2026 ». */
  label: string;
}

const FIELD_BUTTON =
  'h-[48px] shrink-0 rounded-[18px] bg-ink px-[18px] text-[1rem] font-bold text-canvas';

/** « Ventes » of a trade (ADR-085): the total of the day, then its tickets. */
export function SalesPage({
  currency,
  timeZone,
  period,
  choosing,
  summary,
  sales,
  rows,
  hasNext,
  page,
  params,
  showsSellers,
  readsFigures,
  canSell,
}: {
  currency: string;
  timeZone: string;
  period: SalesPeriod;
  /** « Autre date » is open. */
  choosing: boolean;
  summary: ApiResult<SalesDaySummaryDto>;
  sales: ApiResult<SaleListItemDto[]>;
  rows: SaleListItemDto[];
  hasNext: boolean;
  page: number;
  params: URLSearchParams;
  showsSellers: boolean;
  readsFigures: boolean;
  canSell: boolean;
}) {
  const money = (value: number) => tradeMoney(value, currency);
  const { today, yesterday, day, thisMonth, month, everyDay } = period;
  const byDay = !everyDay && !month;
  const other =
    choosing ||
    (byDay && day !== today && day !== yesterday) ||
    (month !== null && month !== thisMonth);
  const months = [thisMonth];
  while (months.length < 24) months.push(previousMonth(months.at(-1)!));
  return (
    <div className="flex flex-col gap-[14px]">
      <TradePageTitle>Ventes</TradePageTitle>
      <ChipRow label="Choisir le jour">
        <ChipLink
          href="/espace/ventes"
          chosen={!other && byDay && day === today}
        >
          Aujourd’hui
        </ChipLink>
        <ChipLink
          href={`/espace/ventes?jour=${yesterday}`}
          chosen={!other && byDay && day === yesterday}
        >
          Hier
        </ChipLink>
        <ChipLink
          href={`/espace/ventes?mois=${thisMonth}`}
          chosen={!other && month === thisMonth}
        >
          Ce mois
        </ChipLink>
        <ChipLink href="/espace/ventes?choisir=1" chosen={other}>
          Autre date
        </ChipLink>
        <ChipLink href="/espace/ventes?vue=toutes" chosen={everyDay}>
          Toutes
        </ChipLink>
      </ChipRow>
      {other && (
        <div className="flex flex-col gap-[10px] sm:flex-row sm:gap-[24px]">
          <form action="/espace/ventes" className="flex gap-[8px]">
            <input
              name="jour"
              type="date"
              aria-label="Un jour"
              defaultValue={day}
              max={today}
              className={`${CONTROL} min-w-0 flex-1`}
            />
            <button type="submit" className={FIELD_BUTTON}>
              Voir<span className="sr-only"> ce jour</span>
            </button>
          </form>
          <form action="/espace/ventes" className="flex gap-[8px]">
            <select
              name="mois"
              aria-label="Un mois"
              defaultValue={month ?? thisMonth}
              className={`${CONTROL} min-w-0 flex-1`}
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {capital(monthLabel(m))}
                </option>
              ))}
            </select>
            <button type="submit" className={FIELD_BUTTON}>
              Voir<span className="sr-only"> ce mois</span>
            </button>
          </form>
        </div>
      )}

      {/* A day has its totals; the whole history is only a list. */}
      {everyDay ? null : !summary.ok ? (
        <Alert tone="error">Résumé indisponible : {summary.message}</Alert>
      ) : (
        <section
          aria-labelledby="day-summary"
          className="flex flex-col gap-[10px]"
        >
          <div>
            <h2
              id="day-summary"
              className="text-[1rem] leading-[1.25] font-semibold"
            >
              {summary.data.count} vente{summary.data.count > 1 ? 's' : ''}{' '}
              {period.label}
            </h2>
            <BigAmount>{money(summary.data.total)}</BigAmount>
          </div>
          <dl className="grid grid-cols-2 gap-[8px] empty:hidden md:grid-cols-4">
            {PAYMENT_METHODS.filter((m) => summary.data.byMethod[m] > 0).map(
              (m) => (
                <TradeStat
                  key={m}
                  label={METHODS[m].label}
                  value={money(summary.data.byMethod[m])}
                />
              ),
            )}
          </dl>
          {month && readsFigures && (
            <SharePdfButton
              href={`/espace/ventes/rapport?mois=${month}`}
              fileName={`rapport-ventes-${month}`}
              label="Envoyer le rapport du mois"
            />
          )}
        </section>
      )}

      {!sales.ok ? (
        <Alert tone="error">Ventes indisponibles : {sales.message}</Alert>
      ) : rows.length === 0 ? (
        <p className="py-[14px] text-[1.0625rem]">
          {everyDay
            ? 'Aucune vente pour le moment.'
            : 'Aucune vente à montrer.'}
        </p>
      ) : (
        <ul
          aria-label="Liste des ventes"
          className="grid grid-cols-1 gap-x-[32px] md:grid-cols-2"
        >
          {rows.map((sale) => {
            const cancelled = sale.status === 'cancelled';
            const [first] = sale.methods;
            const method =
              sale.methods.length === 1 && first ? METHODS[first] : null;
            const time = byDay
              ? new Intl.DateTimeFormat('fr', {
                  timeStyle: 'short',
                  timeZone,
                }).format(new Date(sale.occurredAt))
              : formatDateTime(sale.occurredAt, timeZone);
            return (
              <li key={sale.id}>
                <Link href={`/espace/ventes/${sale.id}`} className="flex">
                  <TradeRow
                    lead={
                      <span className="flex size-[44px] shrink-0 items-center justify-center rounded-[14px] bg-trade-tile text-trade-link">
                        <TradeIcon name={method?.icon ?? 'list'} size={24} />
                      </span>
                    }
                    title={sale.customerName || `Ticket ${ticketLabel(sale)}`}
                    detail={
                      <>
                        {[
                          method?.label ?? 'Plusieurs moyens',
                          time,
                          sale.itemCount > 0 &&
                            `${sale.itemCount} article${sale.itemCount > 1 ? 's' : ''}`,
                          showsSellers && formatContact(sale.sellerEmail),
                        ]
                          .filter(Boolean)
                          .join(', ')}
                        {(sale.priceReview ||
                          sale.stockReview ||
                          cancelled) && (
                          <span className="mt-[4px] flex flex-wrap gap-[6px]">
                            {sale.priceReview && (
                              <TradeTag tone="warning">
                                Prix à vérifier
                              </TradeTag>
                            )}
                            {sale.stockReview && (
                              <TradeTag tone="warning">
                                Stock à vérifier
                              </TradeTag>
                            )}
                            {cancelled && (
                              <TradeTag tone="danger">Annulée</TradeTag>
                            )}
                          </span>
                        )}
                      </>
                    }
                  >
                    <span
                      className={
                        cancelled ? 'text-ink-muted line-through' : undefined
                      }
                    >
                      {money(sale.total)}
                    </span>
                  </TradeRow>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination
        path="/espace/ventes"
        params={params}
        page={page}
        hasNext={hasNext}
      />
      {canSell && (
        <PageAction>
          <Link href="/caisse" prefetch={false} className={PAGE_ACTION}>
            <TradeIcon name="till" stroke={2.6} />
            Nouvelle vente
          </Link>
        </PageAction>
      )}
    </div>
  );
}
