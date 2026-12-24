import {
  roleHasPermission,
  type CustomerDto,
  type MeasuredCustomerDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { HexInitials, TradeRow, TradeTag } from '@/components/trade/parts';
import { TradeSearch } from '@/components/trade/search-field';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { formatDate } from '@/lib/format';
import { requireReadyWorkspace } from '@/lib/workspace/load';
import { NewCustomerFab } from '../clients/new-customer-fab';

export const metadata: Metadata = { title: 'Mesures — Nagaw Business' };

/** Customers shown at once: beyond, one searches. */
const SHOWN = 100;

/** « Mesures » of a workshop (ADR-087): everyone, measured first. */
async function Measurements({ searchParams }: PageProps<'/espace/mesures'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  // The tool of one trade: elsewhere there is nothing here.
  if (organization.trade !== 'couture') redirect('/espace');
  const raw = await searchParams;
  const q = typeof raw.q === 'string' ? raw.q.trim().slice(0, 100) : '';
  const query = new URLSearchParams({
    limit: String(SHOWN),
    ...(q ? { q } : {}),
  });
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [measured, customers] = await Promise.all([
    api<MeasuredCustomerDto[]>(`/measurements?${query}`),
    api<CustomerDto[]>(`/customers?${query}`),
  ]);
  if (!measured.ok || !customers.ok)
    return (
      <Alert tone="error">
        Mesures indisponibles :{' '}
        {!measured.ok ? measured.message : !customers.ok && customers.message}
      </Alert>
    );
  const known = new Set(measured.data.map((m) => m.customer.id));
  const others = customers.data.filter((c) => !known.has(c.id));
  const canMeasure = roleHasPermission(organization.role, 'orders.manage');
  return (
    <div className="flex flex-col gap-[14px]">
      <TradePageTitle>Mesures</TradePageTitle>
      <TradeSearch
        action="/espace/mesures"
        label="Chercher un client par nom ou téléphone"
        placeholder="Nom ou téléphone"
        value={q}
      />
      {known.size + others.length === 0 ? (
        <p className="py-[14px] text-[1.0625rem]">
          {q
            ? `Aucun client pour « ${q} ».`
            : 'Ajoutez un client, puis prenez ses mesures : elles restent d’une commande à l’autre.'}
        </p>
      ) : (
        <ul
          aria-label="Clients et mesures"
          className="grid grid-cols-1 gap-x-[32px] md:grid-cols-2"
        >
          {measured.data.map(({ customer, last }) => {
            const count = Object.keys(last.measures).length;
            return (
              <li key={customer.id}>
                <Link
                  href={`/espace/mesures/${customer.id}`}
                  prefetch={false}
                  className="flex"
                >
                  <TradeRow
                    lead={<HexInitials name={customer.name} owes={false} />}
                    title={customer.name}
                    detail={`Mesuré le ${formatDate(last.takenAt, organization.timezone)}`}
                  >
                    {count} mesure{count > 1 ? 's' : ''}
                  </TradeRow>
                </Link>
              </li>
            );
          })}
          {others.map((customer) => (
            <li key={customer.id}>
              <Link
                href={`/espace/mesures/${customer.id}`}
                prefetch={false}
                className="flex"
              >
                <TradeRow
                  lead={<HexInitials name={customer.name} owes={false} />}
                  title={customer.name}
                  detail={customer.phone || 'Pas de téléphone'}
                >
                  <TradeTag tone="neutral">
                    {canMeasure ? 'À mesurer' : 'Pas mesuré'}
                  </TradeTag>
                </TradeRow>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {customers.data.length === SHOWN && (
        <p className="text-ink-muted">
          Les {SHOWN} premiers clients. Cherchez les autres par leur nom.
        </p>
      )}
      {roleHasPermission(organization.role, 'customers.manage') && (
        <NewCustomerFab
          gold
          organizationId={organization.id}
          currency={organization.defaultCurrency}
        />
      )}
    </div>
  );
}

export default function MeasurementsPage(props: PageProps<'/espace/mesures'>) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Measurements {...props} />
    </Suspense>
  );
}
