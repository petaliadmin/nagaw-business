import {
  formatAmount,
  shareBasisPoints,
  type AdminActivityDto,
  type AdminFinancesDto,
  type AdminOverviewDto,
} from '@nagaw/shared';
import {
  Ban,
  FileText,
  Inbox,
  Crown,
  ShoppingCart,
  Store,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { ColumnChart, ShareBar } from '@/components/charts/column-chart';
import { BarList, Change, KpiTile, percent } from '@/components/dashboard/kpi';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { PageFallback } from '@/components/ui/page-fallback';
import { PageHeader } from '@/components/ui/page-header';
import { requirePlatformAdmin } from '@/lib/admin/load';
import { count, dayLabels, monthLabels } from '@/lib/admin/periods';
import { apiAsUser } from '@/lib/api/server';

/** Offers in their fixed order: the colour follows the offer. */
const PLAN_FILLS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3'] as const;

const integer = (n: number) => new Intl.NumberFormat('fr').format(n);
const linkClass =
  'inline-flex min-h-12 items-center font-semibold text-brand-ink underline underline-offset-4';

/**
 * What waits for the administrator, first on the page: each with its
 * number and one touch to act on it.
 */
function ToDo({ o, currency }: { o: AdminOverviewDto; currency: string }) {
  const items = [
    {
      href: '/admin/factures',
      label: 'Factures à encaisser',
      count: o.invoices.pending,
      detail:
        o.invoices.pending > 0
          ? formatAmount(o.invoices.pendingAmount, currency)
          : 'Rien à encaisser',
      urgent: o.invoices.overdue > 0,
      urgentText: `${o.invoices.overdue} en retard`,
      icon: FileText,
    },
    {
      href: '/admin/demandes',
      label: 'Demandes d’offre',
      count: o.pendingRequests,
      detail: o.pendingRequests > 0 ? 'À accepter ou refuser' : 'Aucune',
      urgent: false,
      urgentText: '',
      icon: Inbox,
    },
    {
      href: '/admin/boutiques?vue=suspendues',
      label: 'Boutiques suspendues',
      count: o.shops.suspended,
      detail: o.shops.suspended > 0 ? 'À rouvrir ou garder' : 'Aucune',
      urgent: false,
      urgentText: '',
      icon: Ban,
    },
  ];
  return (
    <nav aria-label="À faire">
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {items.map(
          ({ href, label, count, detail, urgent, urgentText, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                className={`flex min-h-20 items-center gap-3 rounded-3xl px-4 py-3 ${
                  count > 0
                    ? urgent
                      ? 'bg-danger-soft text-danger-ink'
                      : 'bg-warning-soft text-warning-ink'
                    : 'bg-surface text-ink'
                }`}
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-canvas">
                  <Icon aria-hidden className="size-6" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-bold">{label}</span>
                  <span className="text-3xl font-extrabold tabular-nums">
                    {integer(count)}
                  </span>
                  <span className="text-sm">
                    {detail}
                    {urgent ? ` · ${urgentText}` : ''}
                  </span>
                </span>
              </Link>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

async function Overview() {
  const admin = await requirePlatformAdmin();
  if (!admin) return null;
  const [overview, finances, activity] = await Promise.all([
    apiAsUser<AdminOverviewDto>(admin.accessToken, { path: '/admin/overview' }),
    apiAsUser<AdminFinancesDto>(admin.accessToken, { path: '/admin/finances' }),
    apiAsUser<AdminActivityDto>(admin.accessToken, { path: '/admin/activity' }),
  ]);
  if (!overview.ok)
    return (
      <Alert tone="error">
        Tableau de bord indisponible : {overview.message}
      </Alert>
    );
  const o = overview.data;
  const f = finances.ok ? finances.data : null;
  const a = activity.ok ? activity.data : null;
  const salesMoney = (minor: number) =>
    a ? formatAmount(minor, a.currency) : String(minor);
  const sold = a ? a.days.reduce((sum, d) => sum + d.amount, 0) : 0;
  const soldCount = a ? a.days.reduce((sum, d) => sum + d.sales, 0) : 0;

  return (
    <>
      <PageHeader
        title="Tableau de bord"
        description="Ce qui attend une action, puis les revenus et l’activité des boutiques."
      />
      <ToDo o={o} currency={f?.currency ?? 'XOF'} />
      {!finances.ok && (
        <Alert tone="error">Finances indisponibles : {finances.message}</Alert>
      )}
      {!activity.ok && (
        <Alert tone="error">Activité indisponible : {activity.message}</Alert>
      )}

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {f && (
          <KpiTile
            label="Revenu mensuel prévu"
            value={formatAmount(f.expectedMonthlyRevenue, f.currency)}
            tone="brand"
            icon={Wallet}
          >
            {f.months.at(-2) && (
              <Change
                current={f.expectedMonthlyRevenue}
                previous={f.months.at(-2)!.expectedMonthlyRevenue}
              />
            )}
          </KpiTile>
        )}
        {f && (
          <KpiTile
            label="Boutiques payantes"
            value={integer(f.payingShops)}
            tone="accounting"
            icon={Crown}
          >
            <p className="text-base">
              {percent(shareBasisPoints(f.payingShops, f.activeShops))} des
              actives
            </p>
          </KpiTile>
        )}
        {a && (
          <KpiTile
            label="Boutiques qui vendent"
            value={integer(a.shopsSelling.last7Days)}
            tone="stats"
            icon={Store}
          >
            <p className="text-base">
              sur 7 jours, {integer(a.shopsSelling.last30Days)} sur 30 jours
            </p>
          </KpiTile>
        )}
        {a && (
          <KpiTile
            label="Ventes sur 30 jours"
            value={salesMoney(sold)}
            tone="sales"
            icon={ShoppingCart}
          >
            <p className="text-base">{count(soldCount, 'vente', 'ventes')}</p>
          </KpiTile>
        )}
      </dl>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {a && (
          <Card
            title="Ventes des boutiques"
            titleId="sales"
            icon={ShoppingCart}
            tone="sales"
            className="lg:col-span-2"
          >
            <ColumnChart
              title="Montant vendu par jour, toutes boutiques, 30 jours"
              series={[
                { key: 'amount', label: 'Montant vendu', fill: 'bg-chart-1' },
              ]}
              points={a.days.map((d) => ({
                key: d.day,
                ...dayLabels(d.day),
                values: [d.amount],
                detail: count(d.sales, 'vente', 'ventes'),
              }))}
              format={salesMoney}
              empty="Aucune vente enregistrée sur ces 30 jours."
              detailHeader="Ventes"
            />
            {a.otherCurrencyShops > 0 && (
              <p className="mt-3 text-sm text-ink-muted">
                Montants en {a.currency} :{' '}
                {count(a.otherCurrencyShops, 'boutique', 'boutiques')} dans une
                autre devise n’y {a.otherCurrencyShops > 1 ? 'sont' : 'est'} pas
                comptée{a.otherCurrencyShops > 1 ? 's' : ''}.
              </p>
            )}
          </Card>
        )}
        {f && (
          <Card title="Offres des boutiques" titleId="plans" icon={Crown}>
            {f.byPlan.length <= PLAN_FILLS.length ? (
              <ShareBar
                label="Boutiques actives par offre"
                parts={f.byPlan.map((p, i) => ({
                  key: p.key,
                  label: p.name,
                  value: p.shops,
                  fill: PLAN_FILLS[i]!,
                  text: `${count(p.shops, 'boutique', 'boutiques')} · ${percent(
                    shareBasisPoints(p.shops, f.activeShops),
                  )}`,
                }))}
              />
            ) : (
              <BarList
                label="Boutiques actives par offre"
                tone="brand"
                rows={f.byPlan.map((p) => ({
                  key: p.key,
                  name: p.name,
                  value: p.shops,
                  text: count(p.shops, 'boutique', 'boutiques'),
                }))}
              />
            )}
            <Link href="/admin/finances" className={`mt-3 ${linkClass}`}>
              Voir les finances
            </Link>
          </Card>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {a && (
          <Card title="Croissance" titleId="growth" icon={TrendingUp}>
            <ColumnChart
              title="Boutiques créées par mois, sur 12 mois"
              series={[
                { key: 'shops', label: 'Boutiques créées', fill: 'bg-chart-1' },
              ]}
              points={a.months.map((m) => ({
                key: m.month,
                ...monthLabels(m.month),
                values: [m.newShops],
                detail: count(m.newUsers, 'compte créé', 'comptes créés'),
              }))}
              format={integer}
              empty="Aucune boutique créée sur ces 12 mois."
              detailHeader="Comptes créés"
            />
          </Card>
        )}
        {a && (
          <Card
            title="Boutiques qui vendent le plus"
            titleId="top"
            icon={Trophy}
            tone="stats"
          >
            {a.topShops.length === 0 ? (
              <p className="text-ink-muted">
                Aucune vente sur les 30 derniers jours.
              </p>
            ) : (
              <BarList
                label="Les cinq boutiques qui ont le plus vendu sur 30 jours"
                tone="stats"
                rows={a.topShops.map((s) => ({
                  key: s.id,
                  name: (
                    <Link
                      href={`/admin/boutiques/${s.id}`}
                      className="text-brand-ink underline underline-offset-4"
                    >
                      {s.name}
                    </Link>
                  ),
                  value: s.amount,
                  text: `${salesMoney(s.amount)} · ${count(s.sales, 'vente', 'ventes')}`,
                }))}
              />
            )}
          </Card>
        )}
      </div>
    </>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<PageFallback variant="dashboard" />}>
      <Overview />
    </Suspense>
  );
}
