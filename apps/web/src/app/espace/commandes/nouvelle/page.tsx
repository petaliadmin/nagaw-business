import {
  roleHasPermission,
  type CustomerDto,
  type DishDto,
  type MeasuredCustomerDto,
  type CustomerVisitsDto,
  type ProductDto,
  type SalonSettingsDto,
  type StaffDto,
  formatImei,
  imeiDigits,
  isValidImei,
  type ImeiLookupDto,
  type TelephonySettingsDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TakeOutfitOrder } from '@/components/trade/couture/take-order';
import { EmptyCard } from '@/components/trade/restaurant/empty-card';
import { OrderCard } from '@/components/trade/restaurant/order-card';
import { SERVICE_VIEWS, serviceView } from '@/lib/restaurant';
import { TradePageTitle } from '@/components/trade/page-title';
import { TakeRepair } from '@/components/trade/phones/repair-forms';
import { TakeAppointment } from '@/components/trade/salon/take-appointment';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { PageHeader } from '@/components/ui/page-header';
import { apiAsUser } from '@/lib/api/server';
import { todayIn } from '@/lib/format';
import { nowIn, salonOffer } from '@/lib/salon';
import { repairPart } from '@/lib/telephony';
import { requireReadyWorkspace } from '@/lib/workspace/load';
import { OrderForm } from '../order-form';

export const metadata: Metadata = {
  title: 'Nouvelle commande — Nagaw Business',
};

async function NewOrder({
  searchParams,
}: PageProps<'/espace/commandes/nouvelle'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  const header = <PageHeader title="Nouvelle commande" />;
  if (
    !organization.ordersEnabled ||
    !roleHasPermission(organization.role, 'orders.manage')
  )
    return (
      <>
        {header}
        <Alert>
          {organization.ordersEnabled
            ? 'Votre rôle ne permet pas de prendre une commande.'
            : 'Les commandes ne sont pas activées : Paramètres › Mon application.'}
        </Alert>
      </>
    );
  // A workshop takes an outfit and its measurements (ADR-087).
  if (organization.trade === 'couture') {
    const api = <T,>(path: string) =>
      apiAsUser<T>(accessToken, { path, organizationId: organization.id });
    const [people, measured, models, goods] = await Promise.all([
      api<CustomerDto[]>('/customers'),
      api<MeasuredCustomerDto[]>('/measurements'),
      api<ProductDto[]>('/products?kind=service&limit=12'),
      api<ProductDto[]>('/products?kind=product&limit=100'),
    ]);
    if (!people.ok || !measured.ok || !models.ok || !goods.ok)
      return (
        <Alert tone="error">
          Formulaire indisponible :{' '}
          {[people, measured, models, goods]
            .flatMap((result) => (result.ok ? [] : [result.message]))
            .join(' ')}
        </Alert>
      );
    const { client } = await searchParams;
    return (
      <TakeOutfitOrder
        organizationId={organization.id}
        currency={organization.defaultCurrency}
        today={todayIn(organization.timezone)}
        customers={people.data.map(({ id, name, phone }) => ({
          id,
          name,
          phone,
        }))}
        measured={Object.fromEntries(
          measured.data.map(({ customer, last }) => [customer.id, last]),
        )}
        models={models.data.map(({ id, name, salePrice, openPrice }) => ({
          id,
          name,
          salePrice,
          openPrice,
        }))}
        // Sold by the metre: what a workshop cuts.
        fabrics={goods.data
          .filter((product) => product.unit === 'metre')
          .map(({ id, name, trackStock, stockQuantity }) => ({
            id,
            name,
            left: trackStock ? stockQuantity : null,
          }))}
        customerId={people.data.find((c) => c.id === client)?.id}
      />
    );
  }
  // A restaurant takes a meal away or delivers it (ADR-092); a table is
  // taken from the room.
  if (organization.trade === 'restaurant') {
    const api = <T,>(path: string) =>
      apiAsUser<T>(accessToken, { path, organizationId: organization.id });
    const view = serviceView((await searchParams).vue);
    if (view === 'salle') redirect('/espace/salle');
    const [people, menu] = await Promise.all([
      api<CustomerDto[]>('/customers'),
      api<DishDto[]>('/restaurant/menu'),
    ]);
    if (!people.ok || !menu.ok)
      return (
        <Alert tone="error">
          Formulaire indisponible :{' '}
          {!people.ok ? people.message : !menu.ok && menu.message}
        </Alert>
      );
    const dishes = menu.data.filter((dish) => dish.onMenu);
    return (
      <>
        <TradePageTitle>
          {view === 'livraison' ? 'Livraison' : 'À emporter'}
        </TradePageTitle>
        {dishes.length === 0 ? (
          <EmptyCard
            canEdit={roleHasPermission(organization.role, 'catalog.manage')}
          />
        ) : (
          <OrderCard
            organizationId={organization.id}
            currency={organization.defaultCurrency}
            dishes={dishes}
            service={SERVICE_VIEWS[view]}
            customers={people.data.map(({ id, name, phone }) => ({
              id,
              name,
              phone,
            }))}
          />
        )}
      </>
    );
  }
  // A phone shop takes a phone to repair (ADR-091).
  if (organization.trade === 'telephonie') {
    const api = <T,>(path: string) =>
      apiAsUser<T>(accessToken, { path, organizationId: organization.id });
    const raw = await searchParams;
    const typed = imeiDigits(typeof raw.imei === 'string' ? raw.imei : '');
    const imei = isValidImei(typed) ? typed : '';
    const [people, settings, goods, found] = await Promise.all([
      api<CustomerDto[]>('/customers'),
      api<TelephonySettingsDto>('/telephony/settings'),
      api<ProductDto[]>('/products?kind=product&limit=100'),
      imei ? api<ImeiLookupDto>(`/handsets/imei/${imei}`) : null,
    ]);
    if (!people.ok || !settings.ok || !goods.ok || (found && !found.ok))
      return (
        <Alert tone="error">
          Formulaire indisponible :{' '}
          {[people, settings, goods, found]
            .flatMap((result) => (!result || result.ok ? [] : [result.message]))
            .join(' ')}
        </Alert>
      );
    return (
      <>
        <TradePageTitle>Déposer un téléphone</TradePageTitle>
        <TakeRepair
          organizationId={organization.id}
          currency={organization.defaultCurrency}
          today={todayIn(organization.timezone)}
          customers={people.data.map(({ id, name, phone }) => ({
            id,
            name,
            phone,
          }))}
          customerId={people.data.find((c) => c.id === raw.client)?.id}
          imei={imei && formatImei(imei)}
          device={
            found?.ok ? found.data.handset?.product.name.slice(0, 80) : ''
          }
          settings={settings.data}
          parts={goods.data.map(repairPart)}
        />
      </>
    );
  }
  // A salon notes an hour, with someone (ADR-089).
  if (organization.trade === 'beaute') {
    const api = <T,>(path: string) =>
      apiAsUser<T>(accessToken, { path, organizationId: organization.id });
    const raw = await searchParams;
    const one = (name: string) => {
      const value = raw[name];
      return typeof value === 'string' ? value : '';
    };
    const [people, services, goods, staff, settings] = await Promise.all([
      api<CustomerDto[]>('/customers'),
      api<ProductDto[]>('/products?kind=service&limit=100'),
      api<ProductDto[]>('/products?kind=product&limit=100'),
      api<StaffDto[]>('/salon/staff'),
      api<SalonSettingsDto>('/salon/settings'),
    ]);
    if (!people.ok || !services.ok || !goods.ok || !staff.ok || !settings.ok)
      return (
        <Alert tone="error">
          Formulaire indisponible :{' '}
          {[people, services, goods, staff, settings]
            .flatMap((result) => (result.ok ? [] : [result.message]))
            .join(' ')}
        </Alert>
      );
    const today = todayIn(organization.timezone);
    const customer = people.data.find((c) => c.id === one('client'));
    const visits = customer
      ? await api<CustomerVisitsDto>(`/salon/customers/${customer.id}`)
      : null;
    const team = staff.data.filter((person) => person.status === 'active');
    const day = one('jour');
    return (
      <TakeAppointment
        organizationId={organization.id}
        currency={organization.defaultCurrency}
        today={today}
        now={nowIn(organization.timezone)}
        customers={people.data.map(({ id, name, phone }) => ({
          id,
          name,
          phone,
        }))}
        offers={[...services.data, ...goods.data].map(salonOffer)}
        staff={team.map(({ id, name }) => ({ id, name }))}
        settings={settings.data}
        preset={{
          customerId: customer?.id,
          day: /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= today ? day : today,
          time: /^([01]\d|2[0-3]):[0-5]\d$/.test(one('heure'))
            ? one('heure')
            : '',
          staffId:
            team.find((person) => person.id === one('coiffeuse'))?.id ??
            (team.length === 1 ? team[0]!.id : ''),
          lastShade: visits?.ok ? visits.data.lastShade : null,
        }}
      />
    );
  }
  const [customers, products] = await Promise.all([
    apiAsUser<CustomerDto[]>(accessToken, {
      path: '/customers?limit=100',
      organizationId: organization.id,
    }),
    apiAsUser<ProductDto[]>(accessToken, {
      path: '/products?limit=100',
      organizationId: organization.id,
    }),
  ]);
  if (!customers.ok || !products.ok) {
    const failed = !customers.ok ? customers : products;
    return (
      <>
        {header}
        <Alert tone="error">
          Formulaire indisponible : {!failed.ok && failed.message}
        </Alert>
      </>
    );
  }
  return (
    <>
      {header}
      <OrderForm
        organizationId={organization.id}
        currency={organization.defaultCurrency}
        today={todayIn(organization.timezone)}
        customers={customers.data}
        products={products.data}
      />
    </>
  );
}

export default function NewOrderPage(
  props: PageProps<'/espace/commandes/nouvelle'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <NewOrder {...props} />
    </Suspense>
  );
}
