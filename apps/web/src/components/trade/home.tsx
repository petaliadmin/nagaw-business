import {
  roleHasPermission,
  sellsGoods,
  showsSection,
  type CustomerDto,
  type CustomerVisitsDto,
  type DeliveryBoardDto,
  type DocumentListItemDto,
  type FamilySummaryDto,
  type FloorDto,
  type MeDto,
  type OrderDto,
  type PharmacyDto,
  type OrdersSummaryDto,
  type OrganizationWithRoleDto,
  type ProductDto,
  type SchoolDto,
  type ShopTrade,
  type StockSummaryDto,
  type TelephonyTodayDto,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { TRADE_ART } from '@/components/marketing/trade-hexagon';
import { Account } from '@/components/shell/account';
import { ShopSwitcher } from '@/components/shell/shop-switcher';
import { Alert } from '@/components/ui/alert';
import { apiAsUser } from '@/lib/api/server';
import { formatCalendarDate, todayIn } from '@/lib/format';
import { formatQuantity } from '@/lib/catalog/labels';
import { currentAppointment, nowIn } from '@/lib/salon';
import { findFamilies } from '@/lib/school';
import { TRADE_NAMES } from '@/lib/shop/trades';
import { WorkshopToday } from './couture/today';
import { PhonesToday } from './phones/today';
import { RestaurantToday } from './restaurant/today';
import { PharmacyToday } from './pharmacy/today';
import { SchoolToday } from './school/today';
import { SalonToday } from './salon/today';
import { Launcher } from './launcher';
import { tradeMoney } from './money';
import { ActionBar, TRADE_ACTION, TradeRow, TradeTag } from './parts';
import { toolsOf } from './tools';
import { TradeIcon } from './trade-icon';
import { TradePattern } from './trade-pattern';

/** The drawing of the trades that are open. */
const ART: Partial<Record<ShopTrade, keyof typeof TRADE_ART>> = {
  couture: 'tailoring',
  beaute: 'beauty',
  quincaillerie: 'hardware',
  telephonie: 'phones',
  restaurant: 'restaurant',
  ecole: 'school',
  pharmacie: 'pharmacy',
};

/** The shop front: its name, what it does, and the drawing of its trade. */
function ShopFront({
  trade,
  name,
  activity,
}: {
  trade: ShopTrade;
  name: string;
  activity: string;
}) {
  return (
    <header className="on-night relative shrink-0 overflow-hidden bg-night pt-[env(safe-area-inset-top)] text-white">
      <div className="relative mx-auto h-[178px] max-w-6xl">
        <TradePattern
          scale={0.65}
          color="color-mix(in srgb, var(--trade-dots) 60%, transparent)"
          className="top-0 right-0 h-[178px] w-[146px]"
        />
        <div className="absolute top-[20px] right-[18px] flex h-[138px] w-[124px] items-center justify-center bg-trade [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]">
          <svg aria-hidden width="82" height="82" viewBox="0 0 100 100">
            {TRADE_ART[ART[trade] ?? 'commerce']}
          </svg>
        </div>
        <div className="absolute inset-y-0 left-[20px] flex w-[calc(100%-164px)] max-w-[620px] flex-col justify-center gap-[8px] min-[390px]:w-[calc(100%-162px)]">
          <h1 className="metier-title line-clamp-3 text-[2.125rem] break-words max-[359px]:text-[1.75rem]">
            {name}
          </h1>
          <p className="line-clamp-2 text-[1rem] font-bold text-gold">
            {activity}
          </p>
        </div>
      </div>
    </header>
  );
}

function RowLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link href={href} prefetch={false} className="block">
        {children}
      </Link>
    </li>
  );
}

/** What the words typed find among the products and the customers. */
async function Results({
  q,
  accessToken,
  organization,
  canReadCustomers,
}: {
  q: string;
  accessToken: string;
  organization: OrganizationWithRoleDto;
  canReadCustomers: boolean;
}) {
  const search = new URLSearchParams({ q, limit: '8', offset: '0' });
  const teaches = organization.trade === 'ecole';
  const [products, customers, families] = await Promise.all([
    apiAsUser<ProductDto[]>(accessToken, {
      path: `/products?${search}`,
      organizationId: organization.id,
    }),
    canReadCustomers && !teaches
      ? apiAsUser<CustomerDto[]>(accessToken, {
          path: `/customers?${search}`,
          organizationId: organization.id,
        })
      : null,
    // A school looks for a child as well as for a parent (ADR-093).
    canReadCustomers && teaches
      ? apiAsUser<FamilySummaryDto[]>(accessToken, {
          path: '/school/families',
          organizationId: organization.id,
        })
      : null,
  ]);
  if (!products.ok)
    return (
      <Alert tone="error">Recherche indisponible : {products.message}</Alert>
    );
  const goods = products.data;
  const people = customers?.ok ? customers.data : [];
  const homes = families?.ok ? findFamilies(families.data, q).slice(0, 8) : [];
  return (
    <>
      {customers && !customers.ok && (
        <Alert tone="error">Clients indisponibles : {customers.message}</Alert>
      )}
      {families && !families.ok && (
        <Alert tone="error">Familles indisponibles : {families.message}</Alert>
      )}
      {goods.length + people.length + homes.length === 0 ? (
        <p className="text-[1.0625rem]">
          Aucun produit ni client pour « {q} ». Vérifiez l’orthographe, ou tapez
          moins de lettres.
        </p>
      ) : (
        <ul aria-label={`Trouvé pour « ${q} »`}>
          {goods.map((product) => (
            <RowLink key={product.id} href={`/espace/produits/${product.id}`}>
              <TradeRow
                title={product.name}
                detail={
                  product.trackStock
                    ? `Reste ${formatQuantity(product.stockQuantity, product.unit)}`
                    : 'Produit ou service'
                }
              >
                {tradeMoney(product.salePrice, organization.defaultCurrency)}
              </TradeRow>
            </RowLink>
          ))}
          {homes.map((family) => (
            <RowLink
              key={family.customerId}
              href={`/espace/familles/${family.customerId}`}
            >
              <TradeRow
                title={family.name}
                detail={family.children
                  .map((child) => `${child.firstName} (${child.className})`)
                  .join(', ')}
              >
                {family.due > 0 &&
                  tradeMoney(family.due, organization.defaultCurrency)}
              </TradeRow>
            </RowLink>
          ))}
          {people.map((person) => (
            <RowLink key={person.id} href={`/espace/clients/${person.id}`}>
              <TradeRow title={person.name} detail={person.phone || 'Client'}>
                {person.balance > 0 &&
                  `Doit ${tradeMoney(person.balance, organization.defaultCurrency)}`}
              </TradeRow>
            </RowLink>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * The home of a trade (ADR-085): every tool in one touch, then the two
 * things that cannot wait, what to buy again and who to remind.
 */
export async function TradeHome({
  trade,
  me,
  organization,
  accessToken,
  q,
}: {
  trade: ShopTrade;
  me: MeDto;
  organization: OrganizationWithRoleDto;
  accessToken: string;
  q: string;
}) {
  const { role } = organization;
  const currency = organization.defaultCurrency;
  const canSell = roleHasPermission(role, 'sales.create');
  const canReadCustomers = roleHasPermission(role, 'customers.read');
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const workshop = trade === 'couture';
  const salon = trade === 'beaute';
  const hardware = trade === 'quincaillerie';
  const phones = trade === 'telephonie';
  const restaurant = trade === 'restaurant';
  const teaches = trade === 'ecole';
  const heals = trade === 'pharmacie';
  const canReadOrders = roleHasPermission(role, 'orders.read');
  const today = todayIn(organization.timezone);
  const canOrder = roleHasPermission(role, 'orders.manage');
  const [
    stock,
    debtors,
    orders,
    alerts,
    outfits,
    visits,
    recalls,
    quotes,
    board,
    bench,
    floor,
    school,
    pharmacy,
  ] = await Promise.all([
    sellsGoods(organization.offer)
      ? api<StockSummaryDto>('/stock/summary')
      : null,
    canReadCustomers && showsSection(organization, 'credit')
      ? api<CustomerDto[]>('/customers?owing=true')
      : null,
    organization.ordersEnabled && roleHasPermission(role, 'orders.read')
      ? api<OrdersSummaryDto>('/orders/summary')
      : null,
    api<{ unread: number }>('/notifications/unread-count'),
    workshop && canReadOrders ? api<OrderDto[]>('/orders?state=open') : null,
    salon && canReadOrders
      ? api<OrderDto[]>(`/orders?state=all&from=${today}&to=${today}`)
      : null,
    salon && canReadCustomers
      ? api<CustomerVisitsDto[]>('/salon/recalls')
      : null,
    hardware && roleHasPermission(role, 'documents.read')
      ? api<DocumentListItemDto[]>('/quotes?limit=50')
      : null,
    hardware && canReadOrders ? api<DeliveryBoardDto>('/deliveries') : null,
    phones && canReadOrders ? api<TelephonyTodayDto>('/telephony/today') : null,
    restaurant && canReadOrders ? api<FloorDto>('/restaurant/floor') : null,
    teaches && canReadCustomers ? api<SchoolDto>('/school') : null,
    heals ? api<PharmacyDto>('/pharmacy') : null,
  ]);
  const appointments = visits?.ok
    ? visits.data.filter((o) => o.salonStep && o.salonStep !== 'paid')
    : [];
  const waiting = quotes?.ok
    ? quotes.data.filter((q) => q.status === 'sent' && !q.expired)
    : [];
  const owing = (debtors?.ok ? debtors.data : [])
    .filter((person) => person.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  const missing = stock?.ok ? stock.data.alerts : [];
  const badges: Record<string, { badge: number; badgeLabel: string }> = {
    ...(orders?.ok && {
      '/espace/commandes': {
        badge: orders.data.dueNow + orders.data.toConfirm,
        badgeLabel: 'à traiter',
      },
    }),
    ...(alerts.ok && {
      '/espace/notifications': {
        badge: alerts.data.unread,
        badgeLabel: 'non lues',
      },
    }),
  };

  const { main, more } = toolsOf(trade, role, organization, {
    stock: stock?.ok ? stock.data.outOfStock + stock.data.lowStock : undefined,
    credit: owing.length,
    orders: orders?.ok ? orders.data.open + orders.data.toConfirm : undefined,
    fittings: orders?.ok ? orders.data.fittingsNow : undefined,
    appointments: appointments.length,
    recalls: recalls?.ok ? recalls.data.length : undefined,
    quotes: waiting.length,
    deliveries: board?.ok
      ? board.data.planned.length + board.data.toPlan.length
      : undefined,
    repairs: bench?.ok ? bench.data.openRepairs : undefined,
    parts: bench?.ok
      ? bench.data.parts.filter((part) => part.needed > part.stock).length
      : undefined,
    tables: floor?.ok
      ? floor.data.tables.filter((table) => table.meal).length
      : undefined,
    lateFamilies: school?.ok ? school.data.lateFamilies : undefined,
    pending: school?.ok ? school.data.pending.length : undefined,
    prescriptions: pharmacy?.ok ? pharmacy.data.prescriptions?.open : undefined,
    lots: pharmacy?.ok
      ? pharmacy.data.soon.lots + pharmacy.data.expired
      : undefined,
    claims: pharmacy?.ok ? (pharmacy.data.claims ?? undefined) : undefined,
    kitchen: floor?.ok ? floor.data.kitchen.cooking : undefined,
    away: floor?.ok
      ? floor.data.away.filter((meal) => meal.service === 'delivery').length
      : undefined,
  });
  // The gold button of the trade, for those who may touch it.
  const action = teaches
    ? canSell &&
      canReadCustomers && {
        href: '/espace/familles?vue=encaisser',
        icon: 'till' as const,
        label: 'Encaisser une mensualité',
      }
    : restaurant
      ? canReadOrders && {
          href: '/espace/salle',
          icon: 'table' as const,
          label: 'Ouvrir la salle',
        }
      : workshop || salon || phones
        ? canOrder && {
            href: '/espace/commandes/nouvelle',
            icon: phones ? ('wrench' as const) : ('plus' as const),
            label: phones
              ? 'Déposer un téléphone'
              : salon
                ? 'Prendre un rendez-vous'
                : 'Prendre une commande',
          }
        : hardware && roleHasPermission(role, 'quotes.manage')
          ? {
              href: '/espace/chantiers',
              icon: 'calc' as const,
              label: 'Calculer un chantier',
            }
          : canSell && {
              href: '/caisse',
              icon: 'till' as const,
              label: heals ? 'Nouvelle vente' : 'Vendre',
            };

  return (
    // One block: the frame of a page spaces its blocks.
    <div className="flex flex-1 flex-col">
      <ShopFront
        trade={trade}
        name={organization.name}
        activity={organization.activity || TRADE_NAMES[trade]}
      />
      <div
        className={`mx-auto flex w-full max-w-6xl flex-col gap-[14px] px-[16px] pt-[14px] md:py-8 ${
          action
            ? 'pb-[calc(110px+env(safe-area-inset-bottom))]'
            : 'pb-[calc(24px+env(safe-area-inset-bottom))]'
        }`}
      >
        <Launcher
          // A search from the top bar starts the field again with its words.
          key={q}
          initialQuery={q}
          results={
            q ? (
              <Results
                q={q}
                accessToken={accessToken}
                organization={organization}
                canReadCustomers={canReadCustomers}
              />
            ) : undefined
          }
          tools={main}
          more={more.map((tool) => ({
            ...tool,
            ...badges[tool.href],
          }))}
        >
          {stock && !stock.ok && (
            <Alert tone="error">Stock indisponible : {stock.message}</Alert>
          )}
          {debtors && !debtors.ok && (
            <Alert tone="error">Crédit indisponible : {debtors.message}</Alert>
          )}
          {outfits && !outfits.ok && (
            <Alert tone="error">
              Commandes indisponibles : {outfits.message}
            </Alert>
          )}
          {visits && !visits.ok && (
            <Alert tone="error">Agenda indisponible : {visits.message}</Alert>
          )}
          {recalls && !recalls.ok && (
            <Alert tone="error">
              Rappels indisponibles : {recalls.message}
            </Alert>
          )}
          {quotes && !quotes.ok && (
            <Alert tone="error">Devis indisponibles : {quotes.message}</Alert>
          )}
          {board && !board.ok && (
            <Alert tone="error">
              Livraisons indisponibles : {board.message}
            </Alert>
          )}
          {bench && !bench.ok && (
            <Alert tone="error">
              Réparations indisponibles : {bench.message}
            </Alert>
          )}
          {floor && !floor.ok && (
            <Alert tone="error">Salle indisponible : {floor.message}</Alert>
          )}
          {school && !school.ok && (
            <Alert tone="error">École indisponible : {school.message}</Alert>
          )}
          {pharmacy && !pharmacy.ok && (
            <Alert tone="error">Lots indisponibles : {pharmacy.message}</Alert>
          )}
          {heals ? (
            pharmacy?.ok && (
              <PharmacyToday pharmacy={pharmacy.data} currency={currency} />
            )
          ) : teaches ? (
            school?.ok && (
              <SchoolToday school={school.data} currency={currency} />
            )
          ) : restaurant ? (
            floor?.ok && (
              <RestaurantToday floor={floor.data} currency={currency} />
            )
          ) : phones ? (
            bench?.ok && <PhonesToday today={bench.data} currency={currency} />
          ) : salon ? (
            <SalonToday
              next={currentAppointment(
                appointments,
                nowIn(organization.timezone),
              )}
              recalls={recalls?.ok ? recalls.data.length : 0}
            />
          ) : workshop ? (
            <WorkshopToday
              orders={outfits?.ok ? outfits.data : []}
              today={today}
              currency={currency}
            />
          ) : (
            missing.length + owing.length + waiting.length > 0 && (
              <ul aria-label="À faire aujourd’hui">
                {waiting.slice(-1).map((quote) => (
                  <RowLink
                    key={quote.id}
                    href={`/espace/factures/devis/${quote.id}`}
                  >
                    <TradeRow
                      title={[quote.customerName, quote.subject]
                        .filter(Boolean)
                        .join(', ')}
                      detail={`Devis du ${formatCalendarDate(quote.date)}`}
                    >
                      <span className="flex flex-col items-end gap-[3px]">
                        {tradeMoney(quote.total, currency)}
                        <TradeTag tone="warning">À relancer</TradeTag>
                      </span>
                    </TradeRow>
                  </RowLink>
                ))}
                {missing.slice(0, 1).map((product) => (
                  <RowLink
                    key={product.id}
                    href={`/espace/produits/${product.id}`}
                  >
                    <TradeRow
                      title={product.name}
                      detail={
                        product.stockLevel === 'out'
                          ? 'Il n’en reste plus'
                          : `Il reste ${formatQuantity(product.stockQuantity, product.unit)}`
                      }
                    >
                      <TradeTag
                        tone={
                          product.stockLevel === 'out' ? 'danger' : 'warning'
                        }
                      >
                        Racheter
                      </TradeTag>
                    </TradeRow>
                  </RowLink>
                ))}
                {owing.slice(0, 1).map((person) => (
                  <RowLink
                    key={person.id}
                    href={`/espace/clients/${person.id}`}
                  >
                    <TradeRow
                      title={person.name}
                      detail={
                        <>
                          Doit{' '}
                          <span className="montant-prive">
                            {tradeMoney(person.balance, currency)}
                          </span>
                        </>
                      }
                    >
                      <TradeTag tone="neutral">Rappeler</TradeTag>
                    </TradeRow>
                  </RowLink>
                ))}
              </ul>
            )
          )}
        </Launcher>
        {me.organizations.length > 1 && (
          <ShopSwitcher
            organization={organization}
            organizations={me.organizations}
            tone="surface"
          />
        )}
        <Account me={me} organization={organization} tone="surface" />
      </div>
      {action && (
        <ActionBar className="md:hidden">
          <Link href={action.href} prefetch={false} className={TRADE_ACTION}>
            <TradeIcon name={action.icon} stroke={2.6} />
            {action.label}
          </Link>
        </ActionBar>
      )}
    </div>
  );
}
