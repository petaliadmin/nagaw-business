import { roleHasPermission, type FamilyDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote } from '@/components/trade/parts';
import { PayForm } from '@/components/trade/school/pay-form';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { yearLeft } from '@/lib/school';
import { requireSchool } from '@/lib/workspace/school';

export const metadata: Metadata = { title: 'Encaisser — Nagaw Business' };

async function Pay({
  params,
  searchParams,
}: PageProps<'/espace/familles/[id]/encaisser'>) {
  const shop = await requireSchool();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'sales.create'))
    return <Alert>Votre rôle ne permet pas d’encaisser.</Alert>;
  const { id } = await params;
  const { jusqua } = await searchParams;
  const family = await api<FamilyDto>(
    `/school/families/${encodeURIComponent(id)}`,
  );
  if (!family.ok && family.status === 404) notFound();
  if (!family.ok)
    return <Alert tone="error">Famille indisponible : {family.message}</Alert>;
  const { data } = family;
  const through =
    typeof jusqua === 'string' && data.months.includes(jusqua) ? jusqua : null;
  return (
    <>
      <TradePageTitle>Encaisser</TradePageTitle>
      {yearLeft(data.pupils) === 0 ? (
        <TradeNote tone="success" icon="ok">
          {data.name} a tout payé jusqu’à la fin de l’année.
        </TradeNote>
      ) : (
        <PayForm
          // Paid, or another month touched: the form starts again.
          key={`${through} ${yearLeft(data.pupils)}`}
          organizationId={organization.id}
          school={organization.name}
          currency={organization.defaultCurrency}
          family={data}
          through={through}
        />
      )}
    </>
  );
}

export default function PayPage(
  props: PageProps<'/espace/familles/[id]/encaisser'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <Pay {...props} />
    </Suspense>
  );
}
