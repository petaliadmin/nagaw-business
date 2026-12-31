import {
  roleHasPermission,
  type MemberDto,
  type PharmacyDto,
  type PrescriptionSummaryDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requirePharmacy } from '@/lib/workspace/pharmacy';
import {
  ChipLink,
  ChipRow,
  PAGE_ACTION,
  PageAction,
  TradeRow,
} from '@/components/trade/parts';
import { PharmacySettingsForm } from '@/components/trade/pharmacy/lot-forms';
import { StepTag } from '@/components/trade/pharmacy/step-tag';
import { TradeIcon } from '@/components/trade/trade-icon';
import { FoldCard } from '@/components/ui/fold-card';
import { formatContact, formatDate } from '@/lib/format';

export const metadata: Metadata = { title: 'Ordonnances — Nagaw Business' };

/** « Ordonnances » (ADR-094): those that wait first. */
async function Prescriptions({
  searchParams,
}: PageProps<'/espace/ordonnances'>) {
  const shop = await requirePharmacy();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  if (!roleHasPermission(role, 'sales.create'))
    return <Alert>Votre rôle ne permet pas de voir les ordonnances.</Alert>;
  const all = (await searchParams).vue === 'toutes';
  const canSet = roleHasPermission(role, 'organization.update');
  const [list, pharmacy, members] = await Promise.all([
    api<PrescriptionSummaryDto[]>(
      `/pharmacy/prescriptions?state=${all ? 'all' : 'open'}`,
    ),
    canSet ? api<PharmacyDto>('/pharmacy') : null,
    canSet && roleHasPermission(role, 'members.read')
      ? api<MemberDto[]>('/organizations/current/members')
      : null,
  ]);
  if (!list.ok)
    return (
      <Alert tone="error">Ordonnances indisponibles : {list.message}</Alert>
    );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Ordonnances</TradePageTitle>
      <ChipRow label="Ordonnances">
        <ChipLink href="/espace/ordonnances" chosen={!all}>
          En cours
        </ChipLink>
        <ChipLink href="/espace/ordonnances?vue=toutes" chosen={all}>
          Toutes
        </ChipLink>
      </ChipRow>
      {list.data.length === 0 ? (
        <p>{all ? 'Aucune ordonnance pour l’instant.' : 'Aucune n’attend.'}</p>
      ) : (
        <ul aria-label="Ordonnances">
          {list.data.map((item) => (
            <li key={item.id}>
              <Link
                href={`/espace/ordonnances/${item.id}`}
                prefetch={false}
                className="block"
              >
                <TradeRow
                  title={item.patient.name}
                  detail={`${item.medicines} ${item.medicines > 1 ? 'médicaments' : 'médicament'}, ${formatDate(item.receivedAt, organization.timezone)}`}
                >
                  <StepTag step={item.step} />
                </TradeRow>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {pharmacy && !pharmacy.ok && (
        <Alert tone="error">Réglages indisponibles : {pharmacy.message}</Alert>
      )}
      {members && !members.ok && (
        <Alert tone="error">Équipe indisponible : {members.message}</Alert>
      )}
      {pharmacy?.ok && members?.ok && (
        <FoldCard title="Pharmaciens">
          <PharmacySettingsForm
            organizationId={organization.id}
            settings={pharmacy.data.settings}
            team={members.data
              .filter((member) => member.role !== 'viewer')
              .map(({ userId, email }) => ({
                userId,
                name: formatContact(email),
              }))}
          />
        </FoldCard>
      )}
      <PageAction>
        <Link href="/espace/ordonnances/nouvelle" className={PAGE_ACTION}>
          <TradeIcon name="plus" stroke={2.6} />
          Recevoir une ordonnance
        </Link>
      </PageAction>
    </div>
  );
}

export default function PrescriptionsPage(
  props: PageProps<'/espace/ordonnances'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Prescriptions {...props} />
    </Suspense>
  );
}
