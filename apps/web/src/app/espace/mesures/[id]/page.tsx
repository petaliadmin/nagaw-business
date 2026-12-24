import {
  changedMeasures,
  MEASURE_KEYS,
  MEASURES,
  roleHasPermission,
  type CustomerDetailDto,
  type MeasurementDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { MeasureForm } from '@/components/trade/couture/measure-form';
import {
  ChipLink,
  ChipRow,
  TradeNote,
  TradeRow,
} from '@/components/trade/parts';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { apiAsUser } from '@/lib/api/server';
import { formatDate } from '@/lib/format';
import { requireReadyWorkspace } from '@/lib/workspace/load';

export const metadata: Metadata = { title: 'Mesures — Nagaw Business' };

const words = (measurement: MeasurementDto) =>
  MEASURE_KEYS.flatMap((key) => {
    const value = measurement.measures[key];
    return value === undefined
      ? []
      : [`${MEASURES[key]} ${String(value).replace('.', ',')}`];
  }).join(', ');

/** « Seule la taille a changé. »: what moved since the time before. */
function changeWords(last: MeasurementDto, before?: MeasurementDto): string {
  if (!before) return '';
  const changed = changedMeasures(before.measures, last.measures).map((key) =>
    MEASURES[key].toLowerCase(),
  );
  if (changed.length === 0) return ' Rien n’a changé depuis la fois d’avant.';
  return ` Changé depuis la fois d’avant : ${changed.join(', ')}.`;
}

async function Measures({ params }: PageProps<'/espace/mesures/[id]'>) {
  const workspace = await requireReadyWorkspace();
  if (!workspace) return null;
  const { organization, accessToken } = workspace;
  if (organization.trade !== 'couture') redirect('/espace');
  const id = encodeURIComponent((await params).id);
  const api = <T,>(path: string) =>
    apiAsUser<T>(accessToken, { path, organizationId: organization.id });
  const [customer, measurements] = await Promise.all([
    api<CustomerDetailDto>(`/customers/${id}`),
    api<MeasurementDto[]>(`/customers/${id}/measurements`),
  ]);
  if (!customer.ok && customer.status === 404) notFound();
  if (!customer.ok || !measurements.ok)
    return (
      <Alert tone="error">
        Mesures indisponibles :{' '}
        {!customer.ok
          ? customer.message
          : !measurements.ok && measurements.message}
      </Alert>
    );
  const [last, before, ...older] = measurements.data;
  const { role } = organization;
  const canMeasure = roleHasPermission(role, 'orders.manage');
  const day = (iso: string) => formatDate(iso, organization.timezone);
  return (
    <div className="flex w-full max-w-xl flex-col gap-[14px]">
      <h1 className="metier-title text-[1.5rem] break-words md:text-[2.25rem]">
        Mesures de {customer.data.name}
      </h1>
      {last && (
        <TradeNote tone="neutral" icon="tape">
          Prises le {day(last.takenAt)}.{changeWords(last, before)}
          {last.note && ` ${last.note}`}
        </TradeNote>
      )}
      {canMeasure ? (
        <MeasureForm
          organizationId={organization.id}
          customerId={customer.data.id}
          initial={last?.measures ?? {}}
        />
      ) : last ? (
        <dl>
          {MEASURE_KEYS.filter((key) => last.measures[key] !== undefined).map(
            (key) => (
              <div
                key={key}
                className="flex min-h-[52px] items-center justify-between border-b border-line text-[1.0625rem]"
              >
                <dt>{MEASURES[key]}</dt>
                <dd className="font-bold">
                  {String(last.measures[key]).replace('.', ',')} cm
                </dd>
              </div>
            ),
          )}
        </dl>
      ) : (
        <p>Ce client n’a pas encore été mesuré.</p>
      )}
      <ChipRow label="Ce client">
        <ChipLink href={`/espace/clients/${customer.data.id}`} chosen={false}>
          Sa fiche
        </ChipLink>
        {canMeasure && (
          <ChipLink
            href={`/espace/commandes/nouvelle?client=${customer.data.id}`}
            chosen={false}
          >
            Prendre une commande
          </ChipLink>
        )}
      </ChipRow>
      {before && (
        <FoldCard title="Mesures d’avant">
          <ul>
            {[before, ...older].map((measurement) => (
              <li key={measurement.id}>
                <TradeRow
                  title={day(measurement.takenAt)}
                  detail={[words(measurement), measurement.note]
                    .filter(Boolean)
                    .join('. ')}
                />
              </li>
            ))}
          </ul>
        </FoldCard>
      )}
    </div>
  );
}

export default function MeasuresPage(props: PageProps<'/espace/mesures/[id]'>) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <Measures {...props} />
    </Suspense>
  );
}
