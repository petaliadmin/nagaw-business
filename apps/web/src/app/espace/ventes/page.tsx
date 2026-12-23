import {
  formatAmount,
  isoMonthSchema,
  monthLabel,
  PAYMENT_METHODS,
  previousMonth,
  type PaymentMethod,
  roleHasPermission,
  type SaleListItemDto,
  type SalesDaySummaryDto,
} from '@nagaw/shared';
import {
  Banknote,
  CalendarDays,
  CalendarRange,
  CheckCheck,
  CreditCard,
  HandCoins,
  Plus,
  Receipt,
  Smartphone,
  type LucideIcon,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { SharePdfButton } from '@/app/espace/factures/document-actions';
import { CONTROL } from '@/components/form-field';
import { SalesPage as SalesPageOfTrade } from '@/components/trade/pages/sales';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button-link';
import { buttonClasses } from '@/components/ui/button-styles';
import { EmptyState } from '@/components/ui/empty-state';
import { Figure } from '@/components/ui/figure';
import { InlineAmount } from '@/components/ui/inline-amount';
import { PageFallback } from '@/components/ui/page-fallback';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { apiAsUser } from '@/lib/api/server';
import {
  formatCalendarDate,
  formatContact,
  formatDateTime,
  todayIn,
} from '@/lib/format';
import { pageNumber, pageParams, pageRows } from '@/lib/pagination';
import { PAYMENT_LABELS } from '@/lib/sales/labels';
import { ticketLabel } from '@/lib/sales/ticket';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Ventes — Nagaw Business' };

/** How each means of payment shows in the day's summary. */
const PAYMENT_ICONS: Record<PaymentMethod, LucideIcon> = {
  cash: Banknote,
  mobile_money: Smartphone,
  card: CreditCard,
  credit: HandCoins,
};
/** The day before a calendar date (YYYY-MM-DD). */
function previousDay(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** The months offered in « Autre mois », newest first. */
function lastMonths(current: string, count: number): string[] {
  const months = [current];
  while (months.length < count) months.push(previousMonth(months.at(-1)!));
  return months;
}

async function Sales({ searchParams }: PageProps<'/espace/ventes'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  const currency = organization.defaultCurrency;
  const money = (value: number) => formatAmount(value, currency);
  const today = todayIn(organization.timezone);
  const raw = await searchParams;
  const requested = raw.jour;
  const everyDay = raw.vue === 'toutes';
  // A whole month (ADR-082): its sales, their totals and its report.
  const thisMonth = today.slice(0, 7);
  const month =
    !everyDay &&
    typeof raw.mois === 'string' &&
    isoMonthSchema.safeParse(raw.mois).success
      ? raw.mois
      : null;
  const page = pageNumber(raw.page);
  const day =
    typeof requested === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(requested)
      ? requested
      : today;
  const allSales = roleHasPermission(organization.role, 'sales.read_all');

  const [sales, summary] = await Promise.all([
    apiAsUser<SaleListItemDto[]>(accessToken, {
      path: `/sales?${new URLSearchParams({
        ...(everyDay ? { all: 'true' } : month ? { month } : { day }),
        ...pageParams(page),
      })}`,
      organizationId: organization.id,
    }),
    apiAsUser<SalesDaySummaryDto>(accessToken, {
      path: `/sales/summary?${month ? `month=${month}` : `day=${day}`}`,
      organizationId: organization.id,
    }),
  ]);
  const list = sales.ok ? pageRows(sales.data) : null;
  const listParams = new URLSearchParams();
  if (everyDay) listParams.set('vue', 'toutes');
  else if (month) listParams.set('mois', month);
  else if (day !== today) listParams.set('jour', day);
  const dayLabel = month
    ? monthLabel(month)
    : day === today
      ? 'Aujourd’hui'
      : day === previousDay(today)
        ? 'Hier'
        : formatCalendarDate(day);
  // « 12 ventes aujourd’hui », « 340 ventes en décembre 2026 ».
  const shownLabel = month ? `en ${dayLabel}` : dayLabel.toLowerCase();
  const byDay = !everyDay && !month;

  const isToday = byDay && day === today;
  const isYesterday = byDay && day === previousDay(today);
  const isOther = byDay && !isToday && !isYesterday;
  const isThisMonth = month === thisMonth;
  const isOtherMonth = month !== null && !isThisMonth;
  const readsFigures = roleHasPermission(organization.role, 'stats.read');
  const chip = (current: boolean) =>
    buttonClasses(current ? 'primary' : 'secondary', 'shrink-0');

  // A shop that chose its trade has its own screen (ADR-085).
  if (organization.trade)
    return (
      <SalesPageOfTrade
        currency={currency}
        timeZone={organization.timezone}
        period={{
          today,
          yesterday: previousDay(today),
          day,
          thisMonth,
          month,
          everyDay,
          label: isOther ? `le ${dayLabel}` : shownLabel,
        }}
        choosing={raw.choisir === '1'}
        summary={summary}
        sales={sales}
        rows={list?.rows ?? []}
        hasNext={list?.hasNext ?? false}
        page={page}
        params={listParams}
        showsSellers={allSales}
        readsFigures={readsFigures}
        canSell={roleHasPermission(organization.role, 'sales.create')}
      />
    );

  return (
    <>
      <PageHeader
        title="Ventes"
        description={allSales ? undefined : 'Vos ventes.'}
        actions={
          // Straight to the caisse, for whoever may sell (ADR-025).
          roleHasPermission(organization.role, 'sales.create') ? (
            <ButtonLink href="/caisse">
              <Plus aria-hidden className="size-5" />
              Nouvelle vente
            </ButtonLink>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-start gap-2">
        <nav aria-label="Choisir le jour" className="flex flex-wrap gap-2">
          <Link
            href="/espace/ventes"
            aria-current={isToday ? 'true' : undefined}
            className={chip(isToday)}
          >
            Aujourd’hui
          </Link>
          <Link
            href={`/espace/ventes?jour=${previousDay(today)}`}
            aria-current={isYesterday ? 'true' : undefined}
            className={chip(isYesterday)}
          >
            Hier
          </Link>
          <Link
            href={`/espace/ventes?mois=${thisMonth}`}
            aria-current={isThisMonth ? 'true' : undefined}
            className={chip(isThisMonth)}
          >
            Ce mois
          </Link>
          <Link
            href="/espace/ventes?vue=toutes"
            aria-current={everyDay ? 'true' : undefined}
            className={chip(everyDay)}
          >
            Toutes
          </Link>
        </nav>
        <details open={isOther || undefined} className="open:basis-full">
          <summary
            className={`${chip(isOther)} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
          >
            <CalendarDays aria-hidden className="size-5" />
            Autre jour
          </summary>
          <form action="/espace/ventes" className="mt-3 flex items-end gap-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="sales-day" className="font-semibold">
                Jour
              </label>
              <input
                id="sales-day"
                name="jour"
                type="date"
                defaultValue={day}
                max={today}
                className={CONTROL}
              />
            </div>
            <button type="submit" className={buttonClasses('secondary')}>
              Voir
            </button>
          </form>
        </details>
        <details open={isOtherMonth || undefined} className="open:basis-full">
          <summary
            className={`${chip(isOtherMonth)} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
          >
            <CalendarRange aria-hidden className="size-5" />
            Autre mois
          </summary>
          <form action="/espace/ventes" className="mt-3 flex items-end gap-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="sales-month" className="font-semibold">
                Mois
              </label>
              <select
                id="sales-month"
                name="mois"
                defaultValue={month ?? thisMonth}
                className={CONTROL}
              >
                {lastMonths(thisMonth, 24).map((m) => {
                  const label = monthLabel(m);
                  return (
                    <option key={m} value={m}>
                      {label.charAt(0).toUpperCase() + label.slice(1)}
                    </option>
                  );
                })}
              </select>
            </div>
            <button type="submit" className={buttonClasses('secondary')}>
              Voir
            </button>
          </form>
        </details>
      </div>

      {/* A day has its totals; the whole history is only a list. */}
      {everyDay ? null : !summary.ok ? (
        <Alert tone="error">Résumé indisponible : {summary.message}</Alert>
      ) : (
        <section
          aria-labelledby="day-summary"
          className="flex flex-col gap-2 rounded-3xl bg-surface p-4"
        >
          <h2 id="day-summary" className="text-sm font-bold text-ink-muted">
            <span className="sr-only">{dayLabel} : </span>
            {summary.data.count} vente{summary.data.count > 1 ? 's' : ''}{' '}
            <span aria-hidden>{shownLabel}</span>
          </h2>
          <div className="flex flex-col gap-3">
            <dl className="@container flex flex-col">
              <dt className="sr-only">Total, encaissé et à crédit</dt>
              <dd>
                <Figure
                  value={money(summary.data.total)}
                  className="font-extrabold text-ink tabular-nums [--figure-max:2.125rem]"
                />
              </dd>
            </dl>
            <dl className="flex flex-wrap gap-2 empty:hidden">
              {PAYMENT_METHODS.filter((m) => summary.data.byMethod[m] > 0).map(
                (m) => (
                  <div
                    key={m}
                    className="flex min-h-10 items-center gap-1.5 rounded-full bg-canvas px-3.5 font-bold"
                  >
                    <dt>{PAYMENT_LABELS[m]}</dt>
                    <dd className="tabular-nums">
                      {money(summary.data.byMethod[m])}
                    </dd>
                  </div>
                ),
              )}
            </dl>
          </div>
          {/* The report of the month, to send by WhatsApp or e-mail
              (ADR-082): for those who read the shop's figures. */}
          {month && readsFigures && (
            <div className="mt-2 flex flex-col gap-2 border-t border-line pt-3">
              <p className="text-ink-muted">
                Le rapport PDF du mois, à envoyer par WhatsApp ou par e-mail.
              </p>
              <SharePdfButton
                href={`/espace/ventes/rapport?mois=${month}`}
                fileName={`rapport-ventes-${month}`}
                label="Envoyer le rapport du mois"
              />
            </div>
          )}
        </section>
      )}

      {!sales.ok ? (
        <Alert tone="error">Ventes indisponibles : {sales.message}</Alert>
      ) : !list || list.rows.length === 0 ? (
        <EmptyState
          title={
            everyDay
              ? 'Aucune vente pour le moment'
              : month
                ? 'Aucune vente ce mois-là'
                : 'Aucune vente ce jour-là'
          }
        />
      ) : (
        <ul
          aria-label="Liste des ventes"
          className="flex flex-col divide-y divide-line rounded-3xl bg-surface px-2 sm:px-3"
        >
          {list.rows.map((sale) => (
            <li key={sale.id}>
              <Link
                href={`/espace/ventes/${sale.id}`}
                className="flex min-h-18 items-center gap-3 rounded-2xl px-2 py-3 transition-colors hover:bg-surface-muted"
              >
                <span
                  className={`flex size-11 shrink-0 items-center justify-center rounded-full bg-canvas ${
                    sale.status === 'cancelled'
                      ? 'text-ink-muted'
                      : 'text-sales-ink'
                  }`}
                >
                  {(() => {
                    const MethodIcon =
                      sale.methods.length === 1
                        ? PAYMENT_ICONS[sale.methods[0]!]
                        : Receipt;
                    return <MethodIcon aria-hidden className="size-5" />;
                  })()}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold break-words">
                    Ticket {ticketLabel(sale)}
                    {sale.customerName ? ` — ${sale.customerName}` : ''}
                  </span>
                  <span className="break-words text-ink-muted">
                    {sale.methods.map((m) => PAYMENT_LABELS[m]).join(', ')} ·{' '}
                    {!byDay
                      ? formatDateTime(sale.occurredAt, organization.timezone)
                      : new Intl.DateTimeFormat('fr', {
                          timeStyle: 'short',
                          timeZone: organization.timezone,
                        }).format(new Date(sale.occurredAt))}{' '}
                    · {sale.itemCount} article{sale.itemCount > 1 ? 's' : ''}
                    {allSales ? ` · ${formatContact(sale.sellerEmail)}` : ''}
                  </span>
                  {(sale.priceReview ||
                    sale.stockReview ||
                    sale.status === 'cancelled') && (
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {sale.priceReview && (
                        <Badge tone="warning">Prix à vérifier</Badge>
                      )}
                      {sale.stockReview && (
                        <Badge tone="warning">Stock à vérifier</Badge>
                      )}
                      {sale.status === 'cancelled' && (
                        <Badge tone="danger">Annulée</Badge>
                      )}
                    </span>
                  )}
                </span>
                <InlineAmount
                  minor={sale.total}
                  currency={currency}
                  className={`text-lg font-extrabold ${sale.status === 'cancelled' ? 'text-ink-muted line-through' : 'text-ink'}`}
                />
                {/* Listed here, the sale is on the server: two ticks, as a
                    message delivered (ADR-063). */}
                {sale.status !== 'cancelled' && (
                  <CheckCheck
                    role="img"
                    aria-label="Enregistrée"
                    className="size-5 shrink-0 text-sales-ink"
                  />
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {list && list.rows.length > 0 && (
        <p className="text-center text-ink-muted">
          Touchez un ticket pour le renvoyer sur WhatsApp ou l’annuler.
        </p>
      )}
      <Pagination
        path="/espace/ventes"
        params={listParams}
        page={page}
        hasNext={list?.hasNext ?? false}
      />
    </>
  );
}

export default function SalesPage(props: PageProps<'/espace/ventes'>) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Sales {...props} />
    </Suspense>
  );
}
