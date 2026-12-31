import { roleHasPermission, type InsurerDetailDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePharmacy } from '@/lib/workspace/pharmacy';
import { notFound } from 'next/navigation';
import { TradeNote, TradeRow } from '@/components/trade/parts';
import {
  InsurerForm,
  SettleForm,
} from '@/components/trade/pharmacy/prescription-forms';
import { shopMoney } from '@/components/trade/shop-money';
import { FoldCard } from '@/components/ui/fold-card';
import { formatDate } from '@/lib/format';

export const metadata: Metadata = { title: 'Assurance — Nagaw Business' };

/** One insurance (ADR-094): the files it owes, those it paid. */
async function Insurer({ params }: PageProps<'/espace/assurances/[id]'>) {
  const shop = await requirePharmacy();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'customers.manage'))
    return <Alert>Votre rôle ne permet pas de voir les assurances.</Alert>;
  const { id } = await params;
  const insurer = await api<InsurerDetailDto>(
    `/pharmacy/insurers/${encodeURIComponent(id)}`,
  );
  if (!insurer.ok && insurer.status === 404) notFound();
  if (!insurer.ok)
    return (
      <Alert tone="error">Assurance indisponible : {insurer.message}</Alert>
    );
  const { data } = insurer;
  const waiting = data.claims.filter((claim) => claim.settledAt === null);
  const settled = data.claims.filter((claim) => claim.settledAt !== null);
  const money = shopMoney(organization);
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>{data.name}</TradePageTitle>
      {waiting.length === 0 ? (
        <TradeNote tone="success" icon="ok">
          Aucun dossier n’attend.
        </TradeNote>
      ) : (
        <SettleForm
          // Some were paid: the choice starts again.
          key={waiting.map((claim) => claim.saleId).join()}
          organizationId={organization.id}
          insurerId={data.id}
          claims={waiting}
          currency={organization.defaultCurrency}
        />
      )}
      {settled.length > 0 && (
        <FoldCard title="Derniers dossiers payés">
          <ul>
            {settled.map((claim) => (
              <li key={claim.saleId}>
                <Link
                  href={`/espace/ordonnances/${claim.prescriptionId}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={claim.patient}
                    detail={`Payé le ${formatDate(claim.settledAt!, organization.timezone)}`}
                  >
                    {money(claim.amount)}
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        </FoldCard>
      )}
      <FoldCard title="Sa part habituelle">
        <InsurerForm organizationId={organization.id} insurer={data} />
      </FoldCard>
    </div>
  );
}

export default function InsurerPage(
  props: PageProps<'/espace/assurances/[id]'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="detail" />}>
      <Insurer {...props} />
    </Suspense>
  );
}
