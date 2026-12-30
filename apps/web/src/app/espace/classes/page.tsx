import {
  ofMonth,
  roleHasPermission,
  SCHOOL_SECTIONS,
  SECTION_LABELS,
  type SchoolClassDto,
  type SchoolDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import {
  ChipLink,
  ChipRow,
  PAGE_ACTION,
  PageAction,
  TradeNote,
} from '@/components/trade/parts';
import {
  ClassForm,
  SchoolSettingsForm,
} from '@/components/trade/school/school-forms';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { pupilsCount } from '@/lib/school';
import { requireSchool } from '@/lib/workspace/school';

export const metadata: Metadata = { title: 'Classes — Nagaw Business' };

/** « CI, 28 élèves, 3 en retard », and how full the class has paid. */
function ClassRow({ item }: { item: SchoolClassDto }) {
  const ok = item.pupils - item.late;
  return (
    <li>
      <Link
        href={`/espace/classes/${item.id}`}
        prefetch={false}
        className="flex min-h-[74px] items-center gap-[14px] border-b border-line py-[8px]"
      >
        <span
          className={`metier-title w-[76px] shrink-0 break-words ${
            item.name.length > 4 ? 'text-[1.0625rem]' : 'text-[1.75rem]'
          }`}
        >
          {item.name}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex justify-between gap-[8px]">
            <b>{pupilsCount(item.pupils)}</b>
            {item.pupils > 0 && (
              <span
                className={`font-bold ${item.late > 0 ? 'text-danger-ink' : 'text-sales-ink'}`}
              >
                {item.late > 0 ? `${item.late} en retard` : 'À jour'}
              </span>
            )}
          </span>
          <span
            aria-hidden
            className="mt-[7px] block h-[10px] overflow-hidden rounded-[5px] bg-surface"
          >
            <span
              style={{
                width: `${item.pupils === 0 ? 0 : Math.round((ok / item.pupils) * 100)}%`,
              }}
              className="block h-full rounded-[5px] bg-trade-link"
            />
          </span>
        </span>
      </Link>
    </li>
  );
}

/** « Classes » (ADR-093): who is up to date this month. */
async function Classes({ searchParams }: PageProps<'/espace/classes'>) {
  const shop = await requireSchool();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  if (!roleHasPermission(role, 'customers.read'))
    return <Alert>Votre rôle ne permet pas de voir les classes.</Alert>;
  const school = await api<SchoolDto>('/school');
  if (!school.ok)
    return <Alert tone="error">Classes indisponibles : {school.message}</Alert>;
  const { classes, pupils, latePupils, month, settings, year } = school.data;
  const canSet = roleHasPermission(role, 'organization.update');
  const { niveau } = await searchParams;
  const sections = SCHOOL_SECTIONS.filter((section) =>
    classes.some((item) => item.section === section),
  );
  const section = sections.find((key) => key === niveau);
  const late = niveau === 'retard';
  const shown = classes.filter((item) =>
    late ? item.late > 0 : !section || item.section === section,
  );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Classes</TradePageTitle>
      {classes.length === 0 ? (
        <TradeNote tone="neutral" icon="book">
          {canSet
            ? 'Ajoutez vos classes avec leur mensualité : CI, CP, CE1…'
            : 'Le directeur n’a pas encore ajouté les classes.'}
        </TradeNote>
      ) : (
        <>
          <div>
            <p className="font-semibold">Mensualités {ofMonth(month)}</p>
            <p className="metier-title text-[3.375rem] max-[359px]:text-[2.5rem]">
              {pupils - latePupils} sur {pupils}
            </p>
            <p className="text-ink-muted">
              {pupils - latePupils > 1 ? 'élèves' : 'élève'} à jour,{' '}
              {latePupils} en retard
            </p>
          </div>
          <ChipRow label="Niveaux">
            <ChipLink href="/espace/classes" chosen={!section && !late}>
              Toutes
            </ChipLink>
            {sections.length > 1 &&
              sections.map((key) => (
                <ChipLink
                  key={key}
                  href={`/espace/classes?niveau=${key}`}
                  chosen={key === section}
                >
                  {SECTION_LABELS[key]}
                </ChipLink>
              ))}
            <ChipLink href="/espace/classes?niveau=retard" chosen={late}>
              En retard
            </ChipLink>
          </ChipRow>
          {shown.length === 0 ? (
            <p>Aucune classe n’a de retard.</p>
          ) : (
            <ul aria-label="Classes">
              {shown.map((item) => (
                <ClassRow key={item.id} item={item} />
              ))}
            </ul>
          )}
        </>
      )}
      {canSet && (
        <>
          <FoldCard
            title="Ajouter une classe"
            defaultOpen={classes.length === 0}
          >
            <ClassForm
              // Added: the form starts again.
              key={classes.length}
              organizationId={organization.id}
            />
          </FoldCard>
          <FoldCard title={`Année ${year}`}>
            <SchoolSettingsForm
              organizationId={organization.id}
              settings={settings}
            />
          </FoldCard>
        </>
      )}
      {latePupils > 0 && roleHasPermission(role, 'customers.manage') && (
        <PageAction>
          <Link href="/espace/messages" className={PAGE_ACTION}>
            <TradeIcon name="send" stroke={2.6} />
            Rappeler les familles
          </Link>
        </PageAction>
      )}
    </div>
  );
}

export default function ClassesPage(props: PageProps<'/espace/classes'>) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Classes {...props} />
    </Suspense>
  );
}
