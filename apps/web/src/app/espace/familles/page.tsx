import { roleHasPermission, type FamilySummaryDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import {
  ChipLink,
  ChipRow,
  PAGE_ACTION,
  PageAction,
} from '@/components/trade/parts';
import { FamilyRow } from '@/components/trade/school/family-rows';
import { TradeSearch } from '@/components/trade/search-field';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import {
  FAMILIES_SHOWN,
  FAMILY_VIEWS,
  familyView,
  findFamilies,
  inView,
  type FamilyView,
} from '@/lib/school';
import { requireSchool } from '@/lib/workspace/school';

export const metadata: Metadata = { title: 'Familles — Nagaw Business' };

const TITLES: Record<FamilyView, string> = {
  toutes: 'Élèves',
  retard: 'Mensualités',
  encaisser: 'Encaisser',
  jour: 'Élèves',
};

/** The families (ADR-093): to find a child, to see who owes, to receive. */
async function Families({ searchParams }: PageProps<'/espace/familles'>) {
  const shop = await requireSchool();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  if (!roleHasPermission(role, 'customers.read'))
    return <Alert>Votre rôle ne permet pas de voir les familles.</Alert>;
  const raw = await searchParams;
  const view = familyView(raw.vue);
  const q = typeof raw.q === 'string' ? raw.q.trim() : '';
  const families = await api<FamilySummaryDto[]>('/school/families');
  if (!families.ok)
    return (
      <Alert tone="error">Familles indisponibles : {families.message}</Alert>
    );
  const found = findFamilies(families.data, q).filter((f) => inView(f, view));
  const receives =
    view === 'encaisser' && roleHasPermission(role, 'sales.create');
  const words = q ? `&q=${encodeURIComponent(q)}` : '';
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>{TITLES[view]}</TradePageTitle>
      <TradeSearch
        action="/espace/familles"
        label="Chercher une famille"
        placeholder="Un enfant, un parent"
        value={q}
        hidden={{ vue: view === 'toutes' ? '' : view }}
      />
      <ChipRow label="Familles">
        {(Object.keys(FAMILY_VIEWS) as FamilyView[]).map((key) => (
          <ChipLink
            key={key}
            href={`/espace/familles?vue=${key}${words}`}
            chosen={key === view}
          >
            {FAMILY_VIEWS[key]}{' '}
            {families.data.filter((family) => inView(family, key)).length}
          </ChipLink>
        ))}
      </ChipRow>
      {found.length === 0 ? (
        <p>
          {q
            ? `Personne pour « ${q} ». Vérifiez l’orthographe, ou tapez moins de lettres.`
            : view === 'retard'
              ? 'Aucune famille en retard.'
              : view === 'encaisser'
                ? 'Toutes les familles sont à jour.'
                : 'Aucune famille ici pour l’instant.'}
        </p>
      ) : (
        <ul aria-label={FAMILY_VIEWS[view]}>
          {found.slice(0, FAMILIES_SHOWN).map((family) => (
            <FamilyRow
              key={family.customerId}
              family={family}
              currency={organization.defaultCurrency}
              href={
                receives
                  ? `/espace/familles/${family.customerId}/encaisser`
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {found.length > FAMILIES_SHOWN && (
        <p className="text-ink-muted">
          Les {FAMILIES_SHOWN} premières sur {found.length}. Cherchez un nom
          pour trouver les autres.
        </p>
      )}
      {roleHasPermission(role, 'customers.manage') &&
        (view === 'retard' ? (
          <PageAction>
            <Link href="/espace/messages" className={PAGE_ACTION}>
              <TradeIcon name="send" stroke={2.6} />
              Rappeler les familles
            </Link>
          </PageAction>
        ) : (
          view === 'toutes' && (
            <PageAction>
              <Link
                href="/espace/inscriptions/nouvelle"
                className={PAGE_ACTION}
              >
                <TradeIcon name="plus" stroke={2.6} />
                Inscrire un élève
              </Link>
            </PageAction>
          )
        ))}
    </div>
  );
}

export default function FamiliesPage(props: PageProps<'/espace/familles'>) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Families {...props} />
    </Suspense>
  );
}
