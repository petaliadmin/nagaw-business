import {
  roleHasPermission,
  yearSquares,
  type FamilyDto,
  type SchoolDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import {
  BigAmount,
  PAGE_ACTION,
  PageAction,
  TradeNote,
  TradeRow,
  TradeTag,
} from '@/components/trade/parts';
import { PupilRows } from '@/components/trade/school/school-forms';
import { WriteButton } from '@/components/trade/school/write-button';
import { YearSquares } from '@/components/trade/school/year-squares';
import { shopMoney } from '@/components/trade/shop-money';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { buttonClasses } from '@/components/ui/button-styles';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { formatDate } from '@/lib/format';
import { whatsappLink } from '@/lib/sales/ticket';
import {
  childrenCount,
  reminderMessage,
  shortDay,
  yearLeft,
} from '@/lib/school';
import { requireSchool } from '@/lib/workspace/school';

export const metadata: Metadata = { title: 'Famille — Nagaw Business' };

/** One family (ADR-093): one balance, the year in squares, its children. */
async function Family({ params }: PageProps<'/espace/familles/[id]'>) {
  const shop = await requireSchool();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  const { id } = await params;
  const [family, school] = await Promise.all([
    api<FamilyDto>(`/school/families/${encodeURIComponent(id)}`),
    api<SchoolDto>('/school'),
  ]);
  if (!family.ok && family.status === 404) notFound();
  if (!family.ok || !school.ok)
    return (
      <Alert tone="error">
        Famille indisponible :{' '}
        {!family.ok ? family.message : !school.ok && school.message}
      </Alert>
    );
  const { data } = family;
  const money = shopMoney(organization);
  const active = data.pupils.filter((pupil) => pupil.status === 'active');
  const left = yearLeft(active);
  const canPay = roleHasPermission(role, 'sales.create') && left > 0;
  const canEdit = roleHasPermission(role, 'customers.manage');
  const phone = data.parent.phone;
  const squares = yearSquares(data.months, active);
  const pay = `/espace/familles/${data.customerId}/encaisser`;
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>{data.name}</TradePageTitle>
      <div>
        <p className="font-semibold">Reste à payer</p>
        <BigAmount>{money(data.due)}</BigAmount>
        <p className="text-ink-muted">
          {active.length === 0
            ? 'Inscription à valider'
            : data.due === 0
              ? 'À jour'
              : active.length > 1
                ? `Un seul solde pour les ${childrenCount(active.length)}`
                : 'Jusqu’à ce mois'}
        </p>
      </div>
      {data.state === 'planned' && data.promise && (
        <TradeNote tone="neutral" icon="cal">
          {money(data.promise.amount)} prévus le {shortDay(data.promise.dueOn)}.
        </TradeNote>
      )}
      {squares.length > 0 && (
        <YearSquares
          squares={squares}
          currency={organization.defaultCurrency}
          hrefOf={canPay ? (month) => `${pay}?jusqua=${month}` : null}
        />
      )}
      <section aria-labelledby="enfants">
        <h2 id="enfants" className="text-[1.0625rem] font-bold">
          Enfants
        </h2>
        <PupilRows
          organizationId={organization.id}
          pupils={data.pupils}
          classes={school.data.classes.map(({ id: classId, name }) => ({
            id: classId,
            name,
          }))}
          months={data.months}
          currency={organization.defaultCurrency}
          canEdit={canEdit}
        />
        {canEdit && (
          <Link
            href={`/espace/inscriptions/nouvelle?parent=${data.customerId}`}
            prefetch={false}
            className={buttonClasses('secondary', 'mt-[12px]')}
          >
            Inscrire un autre enfant
          </Link>
        )}
      </section>
      <section aria-labelledby="parent">
        <h2 id="parent" className="text-[1.0625rem] font-bold">
          Parent
        </h2>
        <div className="flex items-center gap-[8px]">
          <Link
            href={`/espace/clients/${data.customerId}`}
            prefetch={false}
            className="flex min-w-0 flex-1"
          >
            <TradeRow
              title={data.parent.name}
              detail={
                data.remindedOn
                  ? `Rappelé le ${shortDay(data.remindedOn)}`
                  : 'Reçoit les reçus et les rappels'
              }
            >
              {phone ? (
                <TradeTag tone="success">WhatsApp</TradeTag>
              ) : (
                <TradeTag tone="warning">Sans numéro</TradeTag>
              )}
            </TradeRow>
          </Link>
          {phone && canEdit && data.due > 0 && (
            <WriteButton
              href={whatsappLink(
                reminderMessage(data, organization.name, money),
                phone,
                organization.phoneCountryCode,
              )}
              name={data.parent.name}
              remind={{
                organizationId: organization.id,
                customerId: data.customerId,
              }}
            />
          )}
        </div>
      </section>
      {data.receipts.length > 0 && (
        <FoldCard title="Reçus">
          <ul>
            {data.receipts.map((receipt) => (
              <li key={receipt.saleId}>
                <Link
                  href={`/espace/ventes/${receipt.saleId}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={formatDate(receipt.at, organization.timezone)}
                    detail={`Reçu ${receipt.number}`}
                  >
                    <span className="flex flex-col items-end gap-[3px]">
                      {money(receipt.amount)}
                      {receipt.cancelled && (
                        <TradeTag tone="danger">Annulé</TradeTag>
                      )}
                    </span>
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        </FoldCard>
      )}
      {canPay && (
        <PageAction>
          <Link href={pay} className={PAGE_ACTION}>
            <TradeIcon name="till" stroke={2.6} />
            Encaisser
          </Link>
        </PageAction>
      )}
    </div>
  );
}

export default function FamilyPage(props: PageProps<'/espace/familles/[id]'>) {
  return (
    <Suspense fallback={<PageFallback variant="detail" />}>
      <Family {...props} />
    </Suspense>
  );
}
