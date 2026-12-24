import {
  hoursText,
  roleHasPermission,
  type CustomerVisitsDto,
  type OrderDto,
  type SalonSettingsDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { HexInitials, TradeRow } from '@/components/trade/parts';
import { ReturnForm } from '@/components/trade/salon/settings-forms';
import { shopMoney } from '@/components/trade/shop-money';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { todayIn } from '@/lib/format';
import { orderPerson } from '@/lib/orders';
import { whatsappLink } from '@/lib/sales/ticket';
import {
  addDays,
  appointmentMessage,
  comeBackMessage,
  servicesWords,
} from '@/lib/salon';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Rappels — Nagaw Business' };

/** A person, and the message ready to go. */
function Recall({
  href,
  name,
  detail,
  whatsapp,
  children,
}: {
  href: string;
  name: string;
  detail: string;
  /** Null without a number. */
  whatsapp: string | null;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-[8px]">
      <Link href={href} prefetch={false} className="flex min-w-0 flex-1">
        <TradeRow
          lead={<HexInitials name={name} owes={false} />}
          title={name}
          detail={detail}
        >
          {children}
        </TradeRow>
      </Link>
      {whatsapp ? (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Écrire à ${name} sur WhatsApp`}
          className="flex size-[48px] shrink-0 items-center justify-center rounded-[24px] bg-trade-tile text-trade-link hover:bg-trade-card"
        >
          <TradeIcon name="send" />
        </a>
      ) : (
        <span className="w-[48px] shrink-0 text-center text-[0.875rem] leading-[1.1] text-ink-muted">
          Sans tél.
        </span>
      )}
    </li>
  );
}

/** « Rappels » (ADR-089): those of tomorrow, then those to bring back. */
async function Recalls() {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  // The tool of one trade: elsewhere there is nothing here.
  if (organization.trade !== 'beaute') redirect('/espace');
  const { role } = organization;
  if (!roleHasPermission(role, 'customers.read'))
    return <Alert>Votre rôle ne permet pas de voir les clientes.</Alert>;
  const today = todayIn(organization.timezone);
  const tomorrow = addDays(today, 1);
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [visits, settings, orders] = await Promise.all([
    api<CustomerVisitsDto[]>('/salon/recalls'),
    api<SalonSettingsDto>('/salon/settings'),
    api<OrderDto[]>(`/orders?state=all&from=${tomorrow}&to=${tomorrow}`),
  ]);
  if (!visits.ok || !settings.ok || !orders.ok)
    return (
      <Alert tone="error">
        Rappels indisponibles :{' '}
        {[visits, settings, orders]
          .flatMap((result) => (result.ok ? [] : [result.message]))
          .join(' ')}
      </Alert>
    );
  const money = shopMoney(organization);
  const send = (text: string, phone: string) =>
    phone ? whatsappLink(text, phone, organization.phoneCountryCode) : null;
  const planned = orders.data
    .filter((order) => order.salonStep === 'planned')
    .sort((a, b) => (a.dueTime ?? '').localeCompare(b.dueTime ?? ''));
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[18px]">
      <TradePageTitle>Rappels</TradePageTitle>
      <section aria-labelledby="demain">
        <h2 id="demain" className="text-[1.0625rem] font-bold">
          Attendues demain
        </h2>
        {planned.length === 0 ? (
          <p className="py-[8px]">Aucun rendez-vous demain.</p>
        ) : (
          <ul>
            {planned.map((order) => {
              const person = orderPerson(order);
              return (
                <Recall
                  key={order.id}
                  href={`/espace/commandes/${order.id}`}
                  name={person.name || 'Cliente effacée'}
                  detail={`${servicesWords(order)}${order.staff ? `, avec ${order.staff.name}` : ''}`}
                  whatsapp={send(
                    appointmentMessage(order, organization.name, money),
                    person.phone,
                  )}
                >
                  {order.dueTime && hoursText(order.dueTime)}
                </Recall>
              );
            })}
          </ul>
        )}
      </section>
      <section aria-labelledby="revenir">
        <h2 id="revenir" className="text-[1.0625rem] font-bold">
          À faire revenir
        </h2>
        {visits.data.length === 0 ? (
          <p className="py-[8px]">
            Personne pour le moment. Une cliente apparaît ici quand son temps
            habituel entre deux visites est dépassé.
          </p>
        ) : (
          <ul>
            {visits.data.map((visit) => {
              const weeks = Math.floor(
                (Date.parse(today) - Date.parse(visit.lastVisitOn!)) /
                  (7 * 86_400_000),
              );
              return (
                <Recall
                  key={visit.customer.id}
                  href={`/espace/clients/${visit.customer.id}`}
                  name={visit.customer.name}
                  detail={
                    visit.usualWeeks
                      ? `D’habitude toutes les ${visit.usualWeeks} semaines`
                      : `${visit.visits} visite${visit.visits > 1 ? 's' : ''}`
                  }
                  whatsapp={send(
                    comeBackMessage(
                      visit.customer.name,
                      organization.name,
                      null,
                    ),
                    visit.customer.phone,
                  )}
                >
                  {weeks} sem.
                </Recall>
              );
            })}
          </ul>
        )}
      </section>
      {roleHasPermission(role, 'organization.update') && (
        <FoldCard title="Quand rappeler">
          <ReturnForm
            organizationId={organization.id}
            settings={settings.data}
          />
        </FoldCard>
      )}
    </div>
  );
}

export default function RecallsPage() {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Recalls />
    </Suspense>
  );
}
