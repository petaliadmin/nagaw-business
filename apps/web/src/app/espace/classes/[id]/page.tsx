import { roleHasPermission, type SchoolClassPageDto } from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote, TradeRow, TradeTag } from '@/components/trade/parts';
import { PupilLead } from '@/components/trade/school/lead';
import { RollCall } from '@/components/trade/school/roll-call';
import { ClassForm } from '@/components/trade/school/school-forms';
import { WriteButton } from '@/components/trade/school/write-button';
import { shopMoney } from '@/components/trade/shop-money';
import { Alert } from '@/components/ui/alert';
import { FoldCard } from '@/components/ui/fold-card';
import { PageFallback } from '@/components/ui/page-fallback';
import { whatsappLink } from '@/lib/sales/ticket';
import { absenceMessage } from '@/lib/school';
import { requireSchool } from '@/lib/workspace/school';

export const metadata: Metadata = { title: 'Classe — Nagaw Business' };

/** One class (ADR-093): the roll call, then its pupils. */
async function SchoolClass({ params }: PageProps<'/espace/classes/[id]'>) {
  const shop = await requireSchool();
  if (!shop) return null;
  const { organization, api } = shop;
  const { role } = organization;
  const { id } = await params;
  const page = await api<SchoolClassPageDto>(
    `/school/classes/${encodeURIComponent(id)}`,
  );
  if (!page.ok && page.status === 404) notFound();
  if (!page.ok)
    return <Alert tone="error">Classe indisponible : {page.message}</Alert>;
  const { class: item, pupils, rollCall } = page.data;
  const money = shopMoney(organization);
  const canCall = roleHasPermission(role, 'customers.manage');
  const absent = pupils.filter((pupil) =>
    rollCall?.absent.includes(pupil.studentId),
  );
  return (
    <div className="flex w-full max-w-5xl flex-col gap-[14px]">
      <TradePageTitle>{item.name}</TradePageTitle>
      {pupils.length === 0 ? (
        <TradeNote tone="neutral" icon="people">
          Aucun élève dans cette classe. Inscrivez-les depuis « Inscriptions ».
        </TradeNote>
      ) : (
        <>
          {canCall && (
            <>
              <p className="text-ink-muted">
                {rollCall
                  ? 'L’appel est fait. Un retard ? Touchez l’élève, puis enregistrez.'
                  : 'Tout le monde est présent. Touchez les absents.'}
              </p>
              <RollCall
                // Called on another phone: the squares follow.
                key={rollCall?.takenAt ?? 'jamais'}
                organizationId={organization.id}
                classId={item.id}
                className={item.name}
                pupils={pupils}
                absent={rollCall?.absent ?? null}
              />
            </>
          )}
          {rollCall && absent.length === 0 && (
            <TradeNote tone="success" icon="ok">
              Classe au complet aujourd’hui.
            </TradeNote>
          )}
          {absent.length > 0 && (
            <section aria-labelledby="absents">
              <h2 id="absents" className="text-[1.0625rem] font-bold">
                Prévenir {absent.length}{' '}
                {absent.length > 1 ? 'familles' : 'famille'}
              </h2>
              <ul>
                {absent.map((pupil) => (
                  <li
                    key={pupil.enrollmentId}
                    className="flex items-center gap-[8px]"
                  >
                    <span className="flex min-w-0 flex-1">
                      <TradeRow
                        title={`${pupil.firstName} ${pupil.lastName}`}
                        detail={pupil.parent.name}
                      />
                    </span>
                    {canCall && (
                      <WriteButton
                        name={pupil.parent.name}
                        href={
                          pupil.parent.phone
                            ? whatsappLink(
                                absenceMessage(pupil, organization.name),
                                pupil.parent.phone,
                                organization.phoneCountryCode,
                              )
                            : null
                        }
                      />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="eleves">
            <h2 id="eleves" className="text-[1.0625rem] font-bold">
              Élèves
            </h2>
            <ul className="md:grid md:grid-cols-2 md:gap-x-[28px]">
              {pupils.map((pupil) => (
                <li key={pupil.enrollmentId}>
                  <Link
                    href={`/espace/familles/${pupil.parent.id}`}
                    prefetch={false}
                    className="block"
                  >
                    <TradeRow
                      lead={<PupilLead pupil={pupil} />}
                      title={`${pupil.firstName} ${pupil.lastName}`}
                      detail={pupil.parent.name}
                    >
                      <span className="flex flex-col items-end gap-[3px]">
                        {pupil.due > 0 && money(pupil.due)}
                        {pupil.late > 0 ? (
                          <TradeTag tone="danger">En retard</TradeTag>
                        ) : pupil.due > 0 ? (
                          <TradeTag tone="warning">À payer</TradeTag>
                        ) : (
                          <TradeTag tone="success">À jour</TradeTag>
                        )}
                      </span>
                    </TradeRow>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {roleHasPermission(role, 'organization.update') && (
        <FoldCard title="Modifier la classe">
          <ClassForm organizationId={organization.id} schoolClass={item} />
        </FoldCard>
      )}
    </div>
  );
}

export default function ClassPage(props: PageProps<'/espace/classes/[id]'>) {
  return (
    <Suspense fallback={<PageFallback variant="detail" />}>
      <SchoolClass {...props} />
    </Suspense>
  );
}
