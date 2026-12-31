import { roleHasPermission, type InsurerDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePharmacy } from '@/lib/workspace/pharmacy';
import {
  BigAmount,
  TradeNote,
  TradeRow,
  TradeTag,
} from '@/components/trade/parts';
import { InsurerForm } from '@/components/trade/pharmacy/prescription-forms';
import { shopMoney } from '@/components/trade/shop-money';
import { FoldCard } from '@/components/ui/fold-card';

export const metadata: Metadata = { title: 'Assurances — Nagaw Business' };

/** « Assurances » (ADR-094): what each one owes. */
async function Insurers() {
  const shop = await requirePharmacy();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'customers.manage'))
    return <Alert>Votre rôle ne permet pas de voir les assurances.</Alert>;
  const insurers = await api<InsurerDto[]>('/pharmacy/insurers');
  if (!insurers.ok)
    return (
      <Alert tone="error">Assurances indisponibles : {insurers.message}</Alert>
    );
  const money = shopMoney(organization);
  const owed = insurers.data.reduce((sum, item) => sum + item.pendingAmount, 0);
  const files = insurers.data.reduce((sum, item) => sum + item.pending, 0);
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Assurances</TradePageTitle>
      {insurers.data.length === 0 ? (
        <TradeNote tone="neutral" icon="shield">
          Ajoutez les assurances et les IPM de vos patients, avec la part
          qu’elles paient.
        </TradeNote>
      ) : (
        <>
          <div>
            <p className="font-semibold">Elles vous doivent</p>
            <BigAmount>{money(owed)}</BigAmount>
            <p className="text-ink-muted">
              {files === 0
                ? 'Aucun dossier n’attend'
                : `${files} ${files > 1 ? 'dossiers attendent' : 'dossier attend'}`}
            </p>
          </div>
          <ul aria-label="Assurances">
            {insurers.data.map((item) => (
              <li key={item.id}>
                <Link
                  href={`/espace/assurances/${item.id}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={item.name}
                    detail={`Paie ${item.coveragePercent} % d’habitude`}
                  >
                    <span className="flex flex-col items-end gap-[3px]">
                      {item.pending > 0 && money(item.pendingAmount)}
                      {item.pending > 0 ? (
                        <TradeTag tone="warning">
                          {item.pending}{' '}
                          {item.pending > 1 ? 'dossiers' : 'dossier'}
                        </TradeTag>
                      ) : (
                        <TradeTag tone="success">À jour</TradeTag>
                      )}
                    </span>
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <FoldCard
        title="Ajouter une assurance"
        defaultOpen={insurers.data.length === 0}
      >
        <InsurerForm
          // Added: the form starts again.
          key={insurers.data.length}
          organizationId={organization.id}
        />
      </FoldCard>
    </div>
  );
}

export default function InsurersPage() {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Insurers />
    </Suspense>
  );
}
