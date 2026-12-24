import {
  roleHasPermission,
  type SalonSettingsDto,
  type StaffDto,
  type StaffEarningsDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import {
  ChipLink,
  ChipRow,
  HexInitials,
  TradeNote,
  TradeRow,
} from '@/components/trade/parts';
import { HoursForm, StaffForm } from '@/components/trade/salon/settings-forms';
import { shopMoney } from '@/components/trade/shop-money';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { todayIn } from '@/lib/format';
import { PERIODS, resolvePeriod } from '@/lib/treasury/period';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Équipe — Nagaw Business' };

const percent = (basisPoints: number) =>
  `${String(basisPoints / 100).replace('.', ',')} %`;

/** « Équipe » of a salon (ADR-089): who serves, and the share of each. */
async function Team({ searchParams }: PageProps<'/espace/coiffeuses'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  // The tool of one trade: elsewhere there is nothing here.
  if (organization.trade !== 'beaute') redirect('/espace');
  const { role } = organization;
  const period = resolvePeriod(
    await searchParams,
    todayIn(organization.timezone),
  );
  const canReadMoney = roleHasPermission(role, 'treasury.read');
  const canManage = roleHasPermission(role, 'members.manage');
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [staff, settings, earnings] = await Promise.all([
    api<StaffDto[]>('/salon/staff'),
    api<SalonSettingsDto>('/salon/settings'),
    canReadMoney
      ? api<StaffEarningsDto[]>(
          `/salon/earnings?from=${period.from}&to=${period.to}`,
        )
      : null,
  ]);
  if (!staff.ok || !settings.ok || (earnings && !earnings.ok))
    return (
      <Alert tone="error">
        Équipe indisponible :{' '}
        {[staff, settings, earnings]
          .flatMap((result) => (!result || result.ok ? [] : [result.message]))
          .join(' ')}
      </Alert>
    );
  const money = shopMoney(organization);
  const rows = earnings?.ok ? earnings.data : [];
  const due = rows.reduce((sum, row) => sum + row.commission, 0);
  const active = staff.data.filter((person) => person.status === 'active');
  const gone = staff.data.filter((person) => person.status !== 'active');
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Équipe</TradePageTitle>
      {active.length === 0 ? (
        <TradeNote tone="neutral" icon="people">
          Ajoutez celles qui servent les clientes : chacune aura sa colonne dans
          l’agenda et sa part calculée. Elles n’ont pas besoin de compte.
        </TradeNote>
      ) : canReadMoney ? (
        <>
          <ChipRow label="Période">
            {PERIODS.map(({ key, label }) => (
              <ChipLink
                key={key}
                href={`/espace/coiffeuses${key === 'jour' ? '' : `?periode=${key}`}`}
                chosen={period.key === key}
              >
                {label}
              </ChipLink>
            ))}
          </ChipRow>
          <ul aria-label="Parts de l’équipe">
            {rows.map(
              ({ staff: person, appointments, services, commission }) => (
                <li key={person.id}>
                  <TradeRow
                    lead={<HexInitials name={person.name} owes={false} />}
                    title={person.name}
                    detail={`${appointments} rendez-vous, ${money(services)} de prestations`}
                  >
                    {money(commission)}
                  </TradeRow>
                </li>
              ),
            )}
          </ul>
          <p className="flex justify-between border-t-2 border-ink pt-[4px] text-[1.3125rem] leading-[34px] font-bold">
            <span>Parts à verser</span>
            <span className="tabular-nums">{money(due)}</span>
          </p>
          <p className="text-ink-muted">
            Calculé sur les rendez-vous payés. Quand vous versez une part,
            notez-la dans « Dépenses ».
          </p>
        </>
      ) : (
        <ul aria-label="Équipe">
          {active.map((person) => (
            <li key={person.id}>
              <TradeRow
                lead={<HexInitials name={person.name} owes={false} />}
                title={person.name}
              />
            </li>
          ))}
        </ul>
      )}
      {canManage && (
        <>
          <FoldCard title="Ajouter quelqu’un" defaultOpen={active.length === 0}>
            <StaffForm organizationId={organization.id} />
          </FoldCard>
          {active.map((person) => (
            <FoldCard
              key={person.id}
              title={`${person.name}, ${percent(person.commissionBasisPoints ?? 0)}`}
            >
              <StaffForm organizationId={organization.id} person={person} />
            </FoldCard>
          ))}
          {gone.length > 0 && (
            <FoldCard title={`Parties (${gone.length})`}>
              <div className="flex flex-col gap-[24px]">
                {gone.map((person) => (
                  <StaffForm
                    key={person.id}
                    organizationId={organization.id}
                    person={person}
                  />
                ))}
              </div>
            </FoldCard>
          )}
        </>
      )}
      {roleHasPermission(role, 'organization.update') && (
        <FoldCard title="Horaires du salon">
          <HoursForm
            organizationId={organization.id}
            settings={settings.data}
          />
        </FoldCard>
      )}
    </div>
  );
}

export default function TeamPage(props: PageProps<'/espace/coiffeuses'>) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Team {...props} />
    </Suspense>
  );
}
