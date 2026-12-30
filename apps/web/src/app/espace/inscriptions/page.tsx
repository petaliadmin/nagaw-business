import { roleHasPermission, type RegistrationsDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { PAGE_ACTION, PageAction, TradeRow } from '@/components/trade/parts';
import { PupilLead } from '@/components/trade/school/lead';
import { RegistrationAnswer } from '@/components/trade/school/school-forms';
import { shopMoney } from '@/components/trade/shop-money';
import { TradeIcon } from '@/components/trade/trade-icon';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requireSchool } from '@/lib/workspace/school';

export const metadata: Metadata = { title: 'Inscriptions — Nagaw Business' };

/** « Inscriptions » (ADR-093): to validate, then those of the last year. */
async function Registrations() {
  const shop = await requireSchool();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  if (!roleHasPermission(role, 'customers.read'))
    return <Alert>Votre rôle ne permet pas de voir les inscriptions.</Alert>;
  const list = await api<RegistrationsDto>('/school/registrations');
  if (!list.ok)
    return (
      <Alert tone="error">Inscriptions indisponibles : {list.message}</Alert>
    );
  const { pending, former, year } = list.data;
  const canEnroll = roleHasPermission(role, 'customers.manage');
  const money = shopMoney(organization);
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <TradePageTitle>Inscriptions</TradePageTitle>
      <p className="font-semibold">Année {year}</p>
      {pending.length === 0 && former.length === 0 && (
        <p>Aucune inscription n’attend.</p>
      )}
      {pending.length > 0 && (
        <section aria-labelledby="a-valider">
          <h2 id="a-valider" className="text-[1.0625rem] font-bold">
            À valider
          </h2>
          <ul>
            {pending.map((pupil) => (
              <li
                key={pupil.enrollmentId}
                className="flex flex-col gap-[8px] border-b border-line pb-[12px]"
              >
                <span className="[&>span]:border-0">
                  <TradeRow
                    lead={<PupilLead pupil={pupil} />}
                    title={`${pupil.firstName} ${pupil.lastName}`}
                    detail={`${pupil.class.name}, enfant de ${pupil.parent.name}`}
                  >
                    {money(pupil.monthlyFee)}
                  </TradeRow>
                </span>
                {canEnroll && (
                  <RegistrationAnswer
                    organizationId={organization.id}
                    pupil={pupil}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {former.length > 0 && (
        <section aria-labelledby="a-reinscrire">
          <h2 id="a-reinscrire" className="text-[1.0625rem] font-bold">
            Là l’an dernier, à réinscrire
          </h2>
          <ul>
            {former.map((pupil) => {
              const row = (
                <TradeRow
                  lead={<PupilLead pupil={pupil} />}
                  title={`${pupil.firstName} ${pupil.lastName}`}
                  detail={`Était en ${pupil.className}`}
                >
                  {canEnroll && 'Réinscrire'}
                </TradeRow>
              );
              return (
                <li key={pupil.studentId}>
                  {canEnroll ? (
                    <Link
                      href={`/espace/inscriptions/nouvelle?eleve=${pupil.studentId}`}
                      prefetch={false}
                      className="block"
                    >
                      {row}
                    </Link>
                  ) : (
                    row
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {canEnroll && (
        <PageAction>
          <Link href="/espace/inscriptions/nouvelle" className={PAGE_ACTION}>
            <TradeIcon name="plus" stroke={2.6} />
            Inscrire un élève
          </Link>
        </PageAction>
      )}
    </div>
  );
}

export default function RegistrationsPage() {
  return (
    <Suspense fallback={<PageFallback variant="list" />}>
      <Registrations />
    </Suspense>
  );
}
