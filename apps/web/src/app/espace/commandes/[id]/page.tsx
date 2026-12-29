import {
  DEFAULT_DURATION,
  deliveryProgress,
  isOpenOrder,
  minutesOf,
  overlaps,
  SALON_STEP_LABELS,
  SALON_STEPS,
  ORDER_STATUS_LABELS,
  roleHasPermission,
  type AppointmentShareDto,
  type CustomerDto,
  type FloorDto,
  type CustomerVisitsDto,
  type ProductDto,
  type SalonSettingsDto,
  type SalonStep,
  type StaffDto,
  type MeasurementDto,
  type OrderDto,
  WORKSHOP_STEP_LABELS,
  WORKSHOP_STEPS,
  isPriced,
  REPAIR_STEP_LABELS,
  REPAIR_STEPS,
  type ImeiLookupDto,
  type RepairStep,
  type TelephonySettingsDto,
} from '@nagaw/shared';
import { MessageCircle } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { FittingForm, HandOver } from '@/components/trade/couture/order-forms';
import { OrderPhotos } from '@/components/trade/couture/order-photos';
import { siteUrl } from '@/lib/env';
import { WorkshopOrder } from '@/components/trade/couture/order-page';
import { NextStep, StepArrows } from '@/components/trade/step-arrows';
import { setWorkshopStep } from '../workshop-actions';
import {
  ChangeLinesForm,
  MoveForm,
  TakePayment,
} from '@/components/trade/salon/appointment-forms';
import { Appointment } from '@/components/trade/salon/appointment-page';
import {
  NextVisit,
  type VisitProposal,
} from '@/components/trade/salon/next-visit';
import { setSalonStep } from '../salon-actions';
import {
  LoadForm,
  PlainAction,
  SheetAction,
} from '@/components/trade/hardware/delivery-forms';
import { PAGE_ACTION, PageAction } from '@/components/trade/parts';
import { TradeIcon } from '@/components/trade/trade-icon';
import {
  RepairAnswer,
  RepairLinesForm,
  RepairSheetForm,
} from '@/components/trade/phones/repair-forms';
import { KeepFresh } from '@/components/trade/restaurant/clock';
import {
  GoldTouch,
  LeaveButton,
  MoveMealForm,
  OneTouch,
  SplitBill,
} from '@/components/trade/restaurant/meal-forms';
import { MealPage } from '@/components/trade/restaurant/meal-page';
import { changeMeal, setTicketStep } from '../../salle/actions';
import { RepairPage } from '@/components/trade/phones/repair-page';
import { repairPart } from '@/lib/telephony';
import { setRepairStep } from '../../telephones/actions';
import { WorksiteOrderPage } from '@/components/trade/hardware/order-page';
import { FoldCard } from '@/components/ui/fold-card';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonClasses } from '@/components/ui/button-styles';
import { Card } from '@/components/ui/card';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { formatDateTime, todayIn } from '@/lib/format';
import {
  dueLabel,
  ORDER_STATUS_TONES,
  orderPerson,
  orderText,
} from '@/lib/orders';
import {
  addDays,
  appointmentMessage,
  comeBackMessage,
  nowIn,
  salonOffer,
} from '@/lib/salon';
import { PAYMENT_LABELS, PROVIDER_LABELS } from '@/lib/sales/labels';
import { whatsappLink } from '@/lib/sales/ticket';
import { shopMoney } from '@/components/trade/shop-money';
import { requireReadyWorkspace } from '@/lib/workspace/load';
import { ConfirmActions } from './confirm-actions';
import {
  CancelForm,
  DeliverForm,
  DepositForm,
  StatusSteps,
} from './order-actions';

export const metadata: Metadata = { title: 'Commande — Nagaw Business' };

type Props = { params: Promise<{ id: string }> };

function Row({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-3 ${strong ? 'text-lg font-extrabold' : ''}`}
    >
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

const STEP_ACTIONS: Partial<
  Record<SalonStep, { step: SalonStep; label: string; icon: 'ok' | 'scissors' }>
> = {
  planned: { step: 'arrived', label: 'Elle est arrivée', icon: 'ok' },
  arrived: { step: 'serving', label: 'Commencer', icon: 'scissors' },
};

async function SalonOrder({
  workspace: { organization, accessToken },
  order,
}: {
  workspace: NonNullable<Awaited<ReturnType<typeof requireReadyWorkspace>>>;
  order: OrderDto;
}) {
  const { role } = organization;
  const currency = organization.defaultCurrency;
  const today = todayIn(organization.timezone);
  const step = order.salonStep;
  const open = isOpenOrder(order.status);
  const paid = step === 'paid';
  const canManage = roleHasPermission(role, 'orders.manage');
  const canReadCustomers = roleHasPermission(role, 'customers.read');
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [settings, staff, visits, share, services, goods] = await Promise.all([
    api<SalonSettingsDto>('/salon/settings'),
    api<StaffDto[]>('/salon/staff'),
    order.customer && canReadCustomers
      ? api<CustomerVisitsDto>(`/salon/customers/${order.customer.id}`)
      : null,
    paid && roleHasPermission(role, 'treasury.read')
      ? api<{ share: AppointmentShareDto | null }>(
          `/salon/appointments/${order.id}/share`,
        )
      : null,
    open && canManage
      ? api<ProductDto[]>('/products?kind=service&limit=100')
      : null,
    open && canManage
      ? api<ProductDto[]>('/products?kind=product&limit=100')
      : null,
  ]);
  if (!settings.ok || !staff.ok)
    return (
      <Alert tone="error">
        Rendez-vous indisponible :{' '}
        {!settings.ok ? settings.message : !staff.ok && staff.message}
      </Alert>
    );
  const known = visits?.ok ? visits.data : null;
  const person = orderPerson(order);
  const team = staff.data.filter((p) => p.status === 'active');

  // The next visit, proposed at the pace of this customer.
  let proposals: VisitProposal[] = [];
  if (paid && known && person.phone) {
    const inTeam = team.some((p) => p.id === order.staff?.id);
    proposals = await Promise.all(
      [known.returnWeeks, known.returnWeeks + 1].map(async (weeks) => {
        const on = addDays(
          order.dueOn < today ? today : order.dueOn,
          weeks * 7,
        );
        const that =
          inTeam && order.dueTime
            ? await api<OrderDto[]>(`/orders?state=all&from=${on}&to=${on}`)
            : null;
        const slot = {
          start: minutesOf(order.dueTime ?? '00:00'),
          minutes: order.durationMinutes ?? DEFAULT_DURATION,
        };
        return {
          weeks,
          on,
          time: order.dueTime,
          free: that?.ok
            ? !that.data.some(
                (other) =>
                  other.salonStep !== null &&
                  other.staff?.id === order.staff!.id &&
                  other.dueTime !== null &&
                  overlaps(slot, {
                    start: minutesOf(other.dueTime),
                    minutes: other.durationMinutes ?? DEFAULT_DURATION,
                  }),
              )
            : null,
          whatsapp: whatsappLink(
            comeBackMessage(person.name, organization.name, {
              on,
              time: order.dueTime,
              staff: inTeam ? order.staff!.name : null,
            }),
            person.phone,
            organization.phoneCountryCode,
          ),
          book: canManage
            ? `/espace/commandes/nouvelle?${new URLSearchParams({
                client: known.customer.id,
                jour: on,
                ...(order.dueTime && { heure: order.dueTime }),
                ...(inTeam && { coiffeuse: order.staff!.id }),
              })}`
            : null,
        };
      }),
    );
  }
  const next = step && STEP_ACTIONS[step];
  const money = shopMoney(organization);
  return (
    <Appointment
      order={order}
      visits={known}
      share={share?.ok ? share.data.share : null}
      settings={settings.data}
      currency={currency}
      timeZone={organization.timezone}
      steps={
        step &&
        !paid && (
          <StepArrows
            organizationId={organization.id}
            orderId={order.id}
            label="Étapes du rendez-vous"
            steps={SALON_STEPS.map((value) => ({
              value,
              label: SALON_STEP_LABELS[value],
              fixed: value === 'paid',
            }))}
            current={step}
            action={canManage ? setSalonStep : null}
          />
        )
      }
      nextVisit={
        proposals.length > 0 && (
          <NextVisit
            firstName={person.name.split(' ')[0]!}
            staffName={order.staff?.name ?? null}
            proposals={proposals}
          />
        )
      }
    >
      {[visits, share, services, goods].map(
        (result, index) =>
          result &&
          !result.ok && (
            <Alert key={index} tone="error">
              Une partie de la page manque : {result.message}
            </Alert>
          ),
      )}
      {step === 'planned' && person.phone && (
        <a
          href={whatsappLink(
            appointmentMessage(order, organization.name, money),
            person.phone,
            organization.phoneCountryCode,
          )}
          target="_blank"
          rel="noopener noreferrer"
          className={`${buttonClasses('secondary')} self-start`}
        >
          <MessageCircle aria-hidden className="size-5" />
          Envoyer le rendez-vous sur WhatsApp
        </a>
      )}
      {open && canManage && services?.ok && goods?.ok && (
        <FoldCard title="Changer les prestations">
          <ChangeLinesForm
            // Saved, or changed from another phone: the form follows.
            key={JSON.stringify(order.lines)}
            organizationId={organization.id}
            order={order}
            currency={currency}
            offers={[...services.data, ...goods.data].map(salonOffer)}
          />
        </FoldCard>
      )}
      {open && canManage && (
        <FoldCard title="Déplacer le rendez-vous">
          <MoveForm
            key={`${order.dueOn} ${order.dueTime} ${order.durationMinutes} ${order.staff?.id}`}
            organizationId={organization.id}
            order={order}
            today={today}
            now={nowIn(organization.timezone)}
            staff={team.map(({ id, name }) => ({ id, name }))}
            settings={settings.data}
          />
        </FoldCard>
      )}
      <div id="photos" className="scroll-mt-[90px]">
        <FoldCard
          title={`Photos (${order.photos?.length ?? 0})`}
          defaultOpen={(order.photos?.length ?? 0) > 0}
        >
          <OrderPhotos
            organizationId={organization.id}
            order={order}
            canEdit={canManage}
            hint="La coiffure choisie, puis le résultat : vous les retrouvez à la prochaine visite."
          />
        </FoldCard>
      </div>
      {open && canManage && order.remaining > 0 && (
        <FoldCard title="Recevoir une avance">
          <DepositForm organizationId={organization.id} order={order} />
        </FoldCard>
      )}
      {open && roleHasPermission(role, 'orders.cancel') && (
        <FoldCard title="Annuler ce rendez-vous">
          <CancelForm
            organizationId={organization.id}
            order={order}
            currency={currency}
          />
        </FoldCard>
      )}
      {canManage && next && (
        <NextStep
          orderId={order.id}
          step={next.step}
          label={next.label}
          icon={next.icon}
        />
      )}
      {step === 'serving' &&
        canManage &&
        roleHasPermission(role, 'sales.create') && (
          <TakePayment
            organizationId={organization.id}
            order={order}
            currency={currency}
            canCredit={roleHasPermission(role, 'customers.manage')}
          />
        )}
    </Appointment>
  );
}

async function WorksiteOrder({
  workspace: { organization, accessToken },
  order,
}: {
  workspace: NonNullable<Awaited<ReturnType<typeof requireReadyWorkspace>>>;
  order: OrderDto;
}) {
  const { role } = organization;
  const today = todayIn(organization.timezone);
  const open = isOpenOrder(order.status);
  const canManage = roleHasPermission(role, 'orders.manage');
  const canCancel = roleHasPermission(role, 'orders.cancel');
  const deliveries = order.deliveries ?? [];
  const progress = deliveryProgress(order.lines, deliveries);
  const left = progress.filter((row) => row.left > 0);
  const planned = deliveries.filter((d) => d.status === 'planned');
  const started = deliveries.some((d) => d.status === 'delivered');
  const past = order.customer
    ? await apiAsUser<OrderDto[]>(accessToken, {
        path: `/orders?state=closed&customerId=${order.customer.id}`,
        organizationId: organization.id,
      })
    : null;
  const load = (
    <LoadForm
      key={JSON.stringify(left)}
      organizationId={organization.id}
      orderId={order.id}
      today={today}
      firstDay={order.dueOn}
      rows={left.map((row) => ({ ...row, most: row.left, loaded: row.left }))}
    />
  );
  // All the goods are there, or there was nothing to carry.
  const canPay =
    open &&
    canManage &&
    roleHasPermission(role, 'sales.create') &&
    (order.worksiteStep === 'delivered' || progress.length === 0);
  return (
    <WorksiteOrderPage
      order={order}
      currency={organization.defaultCurrency}
      timeZone={organization.timezone}
      today={today}
      pastOrders={past?.ok ? past.data.length : null}
      canInvoice={roleHasPermission(role, 'documents.manage')}
    >
      {open && canManage && left.length > 0 && planned.length > 0 && (
        <FoldCard title="Prévoir une autre livraison">{load}</FoldCard>
      )}
      {open && canManage && order.remaining > 0 && (
        <FoldCard title="Recevoir un acompte">
          <DepositForm organizationId={organization.id} order={order} />
        </FoldCard>
      )}
      {open && canCancel && started && order.worksiteStep !== 'delivered' && (
        <FoldCard title="Arrêter à ce qui est livré">
          <p className="mb-3">
            Le client ne prend pas la suite : la commande ne garde que ce qui
            est livré, et les livraisons prévues sont annulées.
          </p>
          <PlainAction
            kind="stop"
            organizationId={organization.id}
            targetId={order.id}
            label="Arrêter la commande là"
          />
        </FoldCard>
      )}
      {open && canCancel && !started && (
        <FoldCard title="Annuler cette commande">
          <CancelForm
            organizationId={organization.id}
            order={order}
            currency={organization.defaultCurrency}
          />
        </FoldCard>
      )}
      {open && canManage && left.length > 0 && planned.length === 0 && (
        <SheetAction label="Préparer la livraison" icon="truck">
          {load}
        </SheetAction>
      )}
      {open && planned[0] && (
        <PageAction>
          <Link
            href={`/espace/livraisons/${planned[0].id}`}
            className={PAGE_ACTION}
          >
            <TradeIcon name="truck" stroke={2.6} />
            Voir la livraison {planned[0].number}
          </Link>
        </PageAction>
      )}
      {canPay && (
        <TakePayment
          organizationId={organization.id}
          order={order}
          currency={organization.defaultCurrency}
          canCredit={roleHasPermission(role, 'customers.manage')}
        />
      )}
    </WorksiteOrderPage>
  );
}

const REPAIR_NEXT: Partial<Record<RepairStep, [RepairStep, string]>> = {
  received: ['diagnosis', 'Commencer le diagnostic'],
  diagnosis: ['repair', 'Commencer la réparation'],
  repair: ['ready', 'Marquer « Prêt »'],
};

async function RepairOrder({
  workspace: { organization, accessToken },
  order,
}: {
  workspace: NonNullable<Awaited<ReturnType<typeof requireReadyWorkspace>>>;
  order: OrderDto;
}) {
  const { role } = organization;
  const repair = order.repair!;
  const currency = organization.defaultCurrency;
  const today = todayIn(organization.timezone);
  const open = isOpenOrder(order.status);
  const canManage = roleHasPermission(role, 'orders.manage');
  const canCancel = roleHasPermission(role, 'orders.cancel');
  const priced = isPriced(order);
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [settings, goods, found] = await Promise.all([
    open && canManage ? api<TelephonySettingsDto>('/telephony/settings') : null,
    open && canManage
      ? api<ProductDto[]>('/products?kind=product&limit=100')
      : null,
    repair.imei ? api<ImeiLookupDto>(`/handsets/imei/${repair.imei}`) : null,
  ]);
  const handset = found?.ok ? found.data.handset : null;
  const guaranteed = Boolean(
    handset?.sale?.warrantyUntil && handset.sale.warrantyUntil >= today,
  );
  const next = repair.step && REPAIR_NEXT[repair.step];
  return (
    <RepairPage
      order={order}
      shopName={organization.name}
      currency={currency}
      timeZone={organization.timezone}
      countryCode={organization.phoneCountryCode}
      today={today}
      trackingUrl={
        order.trackingToken
          ? `${siteUrl()}/reparation/${order.trackingToken}`
          : null
      }
      handset={handset?.sale ? { id: handset.id, guaranteed } : null}
      steps={
        repair.step && (
          <StepArrows
            organizationId={organization.id}
            orderId={order.id}
            label="Étapes de la réparation"
            steps={REPAIR_STEPS.map((value) => ({
              value,
              label: REPAIR_STEP_LABELS[value],
            }))}
            current={repair.step}
            action={canManage ? setRepairStep : null}
          />
        )
      }
    >
      {[settings, goods, found].map(
        (result, index) =>
          result &&
          !result.ok && (
            <Alert key={index} tone="error">
              Une partie de la page manque : {result.message}
            </Alert>
          ),
      )}
      {open && canManage && priced && !repair.accepted && order.total > 0 && (
        <RepairAnswer
          organizationId={organization.id}
          order={order}
          kind="accept"
          label="Il est d’accord avec ce prix"
        />
      )}
      {open && canManage && settings?.ok && goods?.ok && (
        <FoldCard
          title={priced ? 'Changer le prix' : 'Donner le prix'}
          defaultOpen={!priced && repair.step !== 'received'}
        >
          <RepairLinesForm
            // Saved, or changed from another phone: the form follows.
            key={JSON.stringify(order.lines)}
            organizationId={organization.id}
            order={order}
            settings={settings.data}
            parts={goods.data.map(repairPart)}
            currency={currency}
          />
        </FoldCard>
      )}
      <div id="photos" className="scroll-mt-[90px]">
        <FoldCard
          title={`Photos (${order.photos?.length ?? 0})`}
          defaultOpen={(order.photos?.length ?? 0) > 0}
        >
          <OrderPhotos
            organizationId={organization.id}
            order={order}
            canEdit={canManage}
            hint="L’état du téléphone à l’arrivée : rayures, coins, écran. Personne ne discute après."
          />
        </FoldCard>
      </div>
      {open && canManage && (
        <div id="fiche" className="scroll-mt-[90px]">
          <FoldCard title="Fiche du téléphone">
            <RepairSheetForm
              key={JSON.stringify(repair)}
              organizationId={organization.id}
              order={order}
            />
          </FoldCard>
        </div>
      )}
      {open && canManage && order.remaining > 0 && (
        <FoldCard title="Recevoir un acompte">
          <DepositForm organizationId={organization.id} order={order} />
        </FoldCard>
      )}
      {open &&
        canCancel &&
        (repair.underWarranty ? (
          <FoldCard title="Sous garantie">
            <RepairAnswer
              organizationId={organization.id}
              order={order}
              kind="paid"
              label="Rendre cette réparation payante"
            />
          </FoldCard>
        ) : (
          order.paid === 0 && (
            <FoldCard title="Réparer sous garantie" defaultOpen={guaranteed}>
              <p className="mb-3">
                Le client ne paie rien. Les pièces du stock sortent quand même.
              </p>
              <RepairAnswer
                organizationId={organization.id}
                order={order}
                kind="free"
                label="C’est sous garantie"
              />
            </FoldCard>
          )
        ))}
      {open && canCancel && (
        <FoldCard title="Rendre sans réparer">
          <CancelForm
            organizationId={organization.id}
            order={order}
            currency={currency}
          />
        </FoldCard>
      )}
      {canManage && next && (
        <NextStep
          orderId={order.id}
          step={next[0]}
          label={next[1]}
          icon={next[0] === 'ready' ? 'ok' : 'wrench'}
        />
      )}
      {repair.step === 'ready' &&
        priced &&
        canManage &&
        roleHasPermission(role, 'sales.create') && (
          <TakePayment
            organizationId={organization.id}
            order={order}
            currency={currency}
            canCredit={roleHasPermission(role, 'customers.manage')}
          />
        )}
    </RepairPage>
  );
}

/** One meal of a restaurant (ADR-092). */
async function MealOrder({
  workspace: { organization, accessToken },
  order,
}: {
  workspace: NonNullable<Awaited<ReturnType<typeof requireReadyWorkspace>>>;
  order: OrderDto;
}) {
  const { role, defaultCurrency: currency, id: organizationId } = organization;
  const meal = order.meal!;
  const floor = await apiAsUser<FloorDto>(accessToken, {
    path: '/restaurant/floor',
    organizationId,
  });
  if (!floor.ok)
    return <Alert tone="error">Repas indisponible : {floor.message}</Alert>;
  const open = isOpenOrder(order.status);
  const canChange = open && roleHasPermission(role, 'orders.manage');
  const canCancel = roleHasPermission(role, 'orders.cancel');
  const canPay = canChange && roleHasPermission(role, 'sales.create');
  const ready = meal.tickets.find((ticket) => ticket.step === 'ready');
  const cooking = meal.tickets.some((ticket) => ticket.step === 'cooking');
  const delivery = meal.service === 'delivery';
  const leaves = delivery && order.status === 'ready' && !cooking && canChange;
  // Hot plates first, then the money; while it cooks, they may order more.
  const serves = canChange && !delivery && meal.service === 'table' && ready;
  const pays = !leaves && !serves && canPay && (!cooking || meal.billAskedAt);
  const more = `/espace/commandes/${order.id}/plats`;
  return (
    <MealPage
      order={order}
      settings={floor.data.settings}
      organizationId={organizationId}
      currency={currency}
      timeZone={organization.timezone}
      now={new Date().toISOString()}
      canChange={canChange}
      canUndoCooked={canCancel}
    >
      {open && <KeepFresh />}
      {canChange && (
        <div className="flex flex-wrap gap-[10px]">
          {(serves || leaves || pays) && (
            <Link href={more} className={buttonClasses('secondary')}>
              Ajouter des plats
            </Link>
          )}
          {meal.service === 'table' && (
            <OneTouch
              action={changeMeal}
              organizationId={organizationId}
              fields={{
                orderId: order.id,
                billAsked: meal.billAskedAt ? '0' : '1',
              }}
              className={buttonClasses('secondary')}
            >
              {meal.billAskedAt
                ? 'Ils ne paient pas encore'
                : 'Ils veulent payer'}
            </OneTouch>
          )}
        </div>
      )}
      {canPay && order.remaining > 0 && !delivery && (
        <FoldCard title="Partager l’addition">
          <SplitBill
            organizationId={organizationId}
            order={order}
            currency={currency}
          />
        </FoldCard>
      )}
      {canChange && meal.service === 'table' && (
        <FoldCard title="Changer de table">
          <MoveMealForm
            // Moved from another phone: the form shows it.
            key={`${meal.table?.id} ${meal.guests}`}
            organizationId={organizationId}
            order={order}
            tables={floor.data.tables
              .filter((table) => !table.meal)
              .map(({ id, name }) => ({
                id,
                name: /^\d/.test(name) ? `Table ${name}` : name,
              }))}
          />
        </FoldCard>
      )}
      {open && canCancel && (
        <FoldCard title="Annuler ce repas">
          <CancelForm
            organizationId={organizationId}
            order={order}
            currency={currency}
          />
        </FoldCard>
      )}
      {serves && (
        <GoldTouch
          key={ready.id}
          action={setTicketStep}
          organizationId={organizationId}
          fields={{ ticketId: ready.id, step: 'served' }}
          icon="ok"
          label={`${meal.name} : c’est servi`}
        />
      )}
      {leaves && (
        <LeaveButton organizationId={organizationId} orderId={order.id} />
      )}
      {pays && (
        <TakePayment
          organizationId={organizationId}
          order={order}
          currency={currency}
          canCredit={
            order.customer !== null &&
            roleHasPermission(role, 'customers.manage')
          }
        />
      )}
      {canChange && !serves && !leaves && !pays && (
        <PageAction>
          <Link href={more} className={PAGE_ACTION}>
            <TradeIcon name="plus" stroke={2.6} />
            Ajouter des plats
          </Link>
        </PageAction>
      )}
    </MealPage>
  );
}

async function Order({ params }: Props) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  const { id } = await params;
  const result = await apiAsUser<OrderDto>(accessToken, {
    path: `/orders/${encodeURIComponent(id)}`,
    organizationId: organization.id,
  });
  if (!result.ok && result.status === 404) notFound();
  if (!result.ok)
    return <Alert tone="error">Commande indisponible : {result.message}</Alert>;
  const order = result.data;
  const currency = organization.defaultCurrency;
  const money = shopMoney(organization);
  const role = organization.role;
  const open = isOpenOrder(order.status);
  const canManage = roleHasPermission(role, 'orders.manage');
  const canDeliver = canManage && roleHasPermission(role, 'sales.create');
  const person = orderPerson(order);
  const toConfirm = order.status === 'to_confirm';
  // A customer with the same number, proposed when accepting (ADR-075).
  let match: { id: string; name: string } | null = null;
  const digits = person.phone.replace(/\D/g, '').slice(-8);
  if (
    toConfirm &&
    canManage &&
    digits.length === 8 &&
    roleHasPermission(role, 'customers.read')
  ) {
    const found = await apiAsUser<CustomerDto[]>(accessToken, {
      path: `/customers?q=${digits}&limit=5`,
      organizationId: organization.id,
    });
    const first = found.ok
      ? found.data.find((c) => c.phone.replace(/\D/g, '').endsWith(digits))
      : undefined;
    if (first) match = { id: first.id, name: first.name };
  }

  // A workshop has its own screen (ADR-087); an order to confirm is
  // answered first, as in any shop.
  if (organization.trade === 'couture' && !toConfirm) {
    const customerId = order.customer?.id;
    const api = <T,>(path: string) =>
      apiAsUser<T>(accessToken, { path, organizationId: organization.id });
    const [measurements, current, past] = await Promise.all([
      customerId && roleHasPermission(role, 'customers.read')
        ? api<MeasurementDto[]>(`/customers/${customerId}/measurements`)
        : null,
      customerId ? api<OrderDto[]>(`/orders?customerId=${customerId}`) : null,
      customerId
        ? api<OrderDto[]>(`/orders?state=closed&customerId=${customerId}`)
        : null,
    ]);
    const nextStep =
      order.step && WORKSHOP_STEPS[WORKSHOP_STEPS.indexOf(order.step) + 1];
    const sewnWith =
      measurements?.ok &&
      measurements.data.find((m) => m.id === order.measurementId);
    return (
      <WorkshopOrder
        order={order}
        measures={sewnWith ? Object.keys(sewnWith.measures).length : null}
        orderCount={
          current?.ok && past?.ok
            ? current.data.length + past.data.length
            : null
        }
        shopName={organization.name}
        currency={currency}
        timeZone={organization.timezone}
        countryCode={organization.phoneCountryCode}
        today={todayIn(organization.timezone)}
        trackingUrl={
          order.trackingToken
            ? `${siteUrl()}/suivi/${order.trackingToken}`
            : null
        }
        steps={
          order.step && (
            <StepArrows
              organizationId={organization.id}
              orderId={order.id}
              label="Étapes de l’atelier"
              steps={WORKSHOP_STEPS.map((value) => ({
                value,
                label: WORKSHOP_STEP_LABELS[value],
              }))}
              current={order.step}
              action={canManage ? setWorkshopStep : null}
            />
          )
        }
      >
        <FoldCard
          title={`Photos (${order.photos?.length ?? 0})`}
          defaultOpen={(order.photos?.length ?? 0) > 0}
        >
          <OrderPhotos
            organizationId={organization.id}
            order={order}
            canEdit={canManage}
          />
        </FoldCard>
        {open && canManage && order.step !== 'ready' && (
          <FoldCard title="Essayage">
            <FittingForm
              // Moved from another phone: the form shows the new day.
              key={`${order.fitting?.on} ${order.fitting?.time}`}
              organizationId={organization.id}
              order={order}
            />
          </FoldCard>
        )}
        {open && canManage && order.remaining > 0 && (
          <FoldCard title="Recevoir une avance">
            <DepositForm organizationId={organization.id} order={order} />
          </FoldCard>
        )}
        {open && roleHasPermission(role, 'orders.cancel') && (
          <FoldCard title="Annuler cette commande">
            <CancelForm
              organizationId={organization.id}
              order={order}
              currency={currency}
            />
          </FoldCard>
        )}
        {canManage && nextStep && (
          <NextStep
            orderId={order.id}
            step={nextStep}
            label={`Marquer « ${WORKSHOP_STEP_LABELS[nextStep]} »`}
          />
        )}
        {open && canDeliver && order.step === 'ready' && (
          <HandOver
            organizationId={organization.id}
            order={order}
            currency={currency}
            canCredit={roleHasPermission(role, 'customers.manage')}
          />
        )}
      </WorkshopOrder>
    );
  }

  // A hardware shop: what is delivered, what is left (ADR-090).
  if (organization.trade === 'quincaillerie' && order.quote)
    return <WorksiteOrder workspace={workspace} order={order} />;

  // A phone to repair: its price, its steps, its owner (ADR-091).
  if (organization.trade === 'telephonie' && order.repair)
    return <RepairOrder workspace={workspace} order={order} />;

  // A meal: what the kitchen has, what they owe (ADR-092).
  if (organization.trade === 'restaurant' && order.meal)
    return <MealOrder workspace={workspace} order={order} />;

  // A salon: who, when, with whom, then the money shared (ADR-089).
  if (organization.trade === 'beaute' && !toConfirm)
    return <SalonOrder workspace={workspace} order={order} />;

  return (
    <>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">
            Commande {order.number}
          </h1>
          <Badge tone={ORDER_STATUS_TONES[order.status]}>
            {ORDER_STATUS_LABELS[order.status]}
          </Badge>
          {order.late && <Badge tone="danger">En retard</Badge>}
        </div>
        <p className="text-lg">
          {order.customer ? (
            <Link
              href={`/espace/clients/${order.customer.id}`}
              className="font-bold underline underline-offset-4"
            >
              {order.customer.name}
            </Link>
          ) : (
            <span className="font-bold">{person.name || 'Client effacé'}</span>
          )}
          {person.phone ? ` · ${person.phone}` : ''}
          {order.source === 'storefront' && (
            <span className="text-ink-muted"> · envoyée de la vitrine</span>
          )}
        </p>
        <p className="text-ink-muted">
          Pour le {dueLabel(order)} ·{' '}
          {order.fulfilment === 'delivery'
            ? 'livraison'
            : 'retrait en boutique'}
        </p>
      </header>

      {order.status === 'delivered' && order.saleId && (
        <Alert tone="success">
          Remise le {formatDateTime(order.deliveredAt!, organization.timezone)}{' '}
          :{' '}
          <Link
            href={`/espace/ventes/${order.saleId}`}
            className="font-bold underline"
          >
            voir le ticket
          </Link>
          .
        </Alert>
      )}
      {order.cancellation && (
        <Alert tone="warning">
          Annulée le{' '}
          {formatDateTime(order.cancellation.at, organization.timezone)} :{' '}
          {order.cancellation.reason}
        </Alert>
      )}

      {toConfirm && canManage && (
        <Card title="À confirmer" titleId="order-confirm">
          <ConfirmActions
            organizationId={organization.id}
            order={order}
            currency={currency}
            shopName={organization.name}
            countryCode={organization.phoneCountryCode}
            match={match}
            canDecline={roleHasPermission(role, 'orders.cancel')}
          />
        </Card>
      )}

      {open && canManage && (
        <Card title="Où en est-elle ?" titleId="order-steps">
          <StatusSteps organizationId={organization.id} order={order} />
        </Card>
      )}

      <Card title="Articles" titleId="order-lines">
        <ul className="flex flex-col divide-y divide-line">
          {order.lines.map((line, index) => (
            <li key={index} className="flex flex-col gap-1 py-2 first:pt-0">
              <div className="flex justify-between gap-3">
                <span className="font-semibold">
                  {line.label} × {String(line.quantity).replace('.', ',')}
                </span>
                <span className="font-bold tabular-nums">
                  {line.priceToSet ? 'Prix à donner' : money(line.lineTotal)}
                </span>
              </div>
              {line.note && <p className="text-ink-muted">{line.note}</p>}
            </li>
          ))}
        </ul>
        <dl className="mt-3 flex flex-col gap-1 border-t border-dashed border-line-strong pt-3">
          {order.deliveryFee > 0 && (
            <>
              <Row label="Articles" value={money(order.itemsTotal)} />
              <Row label="Livraison" value={money(order.deliveryFee)} />
            </>
          )}
          <Row label="Total" value={money(order.total)} strong />
          <Row label="Déjà payé" value={money(order.paid)} />
          <Row label="Reste à payer" value={money(order.remaining)} strong />
        </dl>
      </Card>

      {order.fulfilment === 'delivery' && (
        <Card title="Livraison" titleId="order-delivery">
          <p>{order.deliveryAddress}</p>
          {order.deliveryLandmark && (
            <p className="text-ink-muted">Repère : {order.deliveryLandmark}</p>
          )}
          {order.deliveryPhone && (
            <p>Téléphone sur place : {order.deliveryPhone}</p>
          )}
        </Card>
      )}
      {order.note && (
        <Card title="Note" titleId="order-note">
          <p>{order.note}</p>
        </Card>
      )}

      {order.payments.length > 0 && (
        <Card title="Avances" titleId="order-payments">
          <ul className="flex flex-col gap-1">
            {order.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span>
                  {p.kind === 'refund' ? 'Rendue' : 'Reçue'} ·{' '}
                  {PAYMENT_LABELS[p.method]}
                  {p.provider ? ` (${PROVIDER_LABELS[p.provider]})` : ''} ·{' '}
                  {formatDateTime(p.createdAt, organization.timezone)}
                </span>
                <span className="font-bold tabular-nums">
                  {p.kind === 'refund' ? '−' : ''}
                  {money(p.amount)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <a
        href={whatsappLink(
          orderText(order, organization.name, money),
          person.phone,
          organization.phoneCountryCode,
        )}
        target="_blank"
        rel="noreferrer"
        className={`${buttonClasses('secondary')} self-start`}
      >
        <MessageCircle aria-hidden className="size-5" />
        Envoyer le bon sur WhatsApp
      </a>

      {open && canDeliver && (
        <Card title="Remettre au client" titleId="order-deliver">
          <DeliverForm
            organizationId={organization.id}
            order={order}
            currency={currency}
            canCredit={roleHasPermission(role, 'customers.manage')}
          />
        </Card>
      )}
      {open && canManage && order.remaining > 0 && (
        <Card title="Recevoir une avance" titleId="order-deposit">
          <DepositForm organizationId={organization.id} order={order} />
        </Card>
      )}
      {open && roleHasPermission(role, 'orders.cancel') && (
        <details className="rounded-3xl bg-surface p-4">
          <summary className="flex min-h-12 cursor-pointer items-center font-bold text-danger-ink">
            Annuler cette commande
          </summary>
          <div className="mt-3">
            <CancelForm
              organizationId={organization.id}
              order={order}
              currency={currency}
            />
          </div>
        </details>
      )}
    </>
  );
}

export default function OrderPage(props: Props) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Order {...props} />
    </Suspense>
  );
}
