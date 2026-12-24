import {
  loyaltyCard,
  roleHasPermission,
  type CustomerVisitsDto,
  type SalonSettingsDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote } from '@/components/trade/parts';
import { LoyaltyCard } from '@/components/trade/salon/loyalty-card';
import { LoyaltyForm } from '@/components/trade/salon/settings-forms';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Fidélité — Nagaw Business' };

/** Cards drawn at once: the most faithful. */
const SHOWN = 24;

/** « Fidélité » (ADR-089): the visits already counted, as stars. */
async function Loyalty() {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  // The tool of one trade: elsewhere there is nothing here.
  if (organization.trade !== 'beaute') redirect('/espace');
  if (!roleHasPermission(organization.role, 'customers.read'))
    return <Alert>Votre rôle ne permet pas de voir les clientes.</Alert>;
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [settings, regulars] = await Promise.all([
    api<SalonSettingsDto>('/salon/settings'),
    api<CustomerVisitsDto[]>('/salon/regulars'),
  ]);
  if (!settings.ok || !regulars.ok)
    return (
      <Alert tone="error">
        Fidélité indisponible :{' '}
        {!settings.ok ? settings.message : !regulars.ok && regulars.message}
      </Alert>
    );
  const every = settings.data.loyaltyVisits;
  const canSet = roleHasPermission(organization.role, 'organization.update');
  // A full card first: there is something to give.
  const full = (visit: CustomerVisitsDto) =>
    every !== null && loyaltyCard(visit.visits, every).rewarded ? 0 : 1;
  const cards = [...regulars.data].sort((a, b) => full(a) - full(b));
  return (
    <div className="flex flex-col gap-[14px]">
      <TradePageTitle>Fidélité</TradePageTitle>
      {every === null ? (
        <TradeNote tone="neutral" icon="star">
          Une étoile par visite, une récompense quand la carte est pleine. Les
          visites déjà payées comptent.
          {!canSet && ' Le propriétaire choisit le nombre de visites.'}
        </TradeNote>
      ) : cards.length === 0 ? (
        <p className="text-[1.0625rem]">
          La première étoile vient avec la première visite payée.
        </p>
      ) : (
        <>
          <ul
            aria-label="Cartes"
            className="grid grid-cols-1 gap-[14px] md:grid-cols-2 xl:grid-cols-3"
          >
            {cards.slice(0, SHOWN).map((visit) => (
              <li key={visit.customer.id}>
                <Link
                  href={`/espace/clients/${visit.customer.id}`}
                  prefetch={false}
                  className="block h-full"
                >
                  <LoyaltyCard
                    shopName={organization.name}
                    customerName={visit.customer.name}
                    visits={visit.visits}
                    every={every}
                    reward={settings.data.loyaltyReward}
                  />
                </Link>
              </li>
            ))}
          </ul>
          {cards.length > SHOWN && (
            <p className="text-ink-muted">
              Les {SHOWN} plus fidèles. La carte des autres se lit sur leur
              rendez-vous.
            </p>
          )}
        </>
      )}
      {canSet && (
        <FoldCard title="Régler la carte" defaultOpen={every === null}>
          <LoyaltyForm
            organizationId={organization.id}
            settings={settings.data}
          />
        </FoldCard>
      )}
    </div>
  );
}

export default function LoyaltyPage() {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Loyalty />
    </Suspense>
  );
}
