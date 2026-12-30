import {
  roleHasPermission,
  type CustomerDto,
  type RegistrationsDto,
  type SchoolDto,
} from '@nagaw/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { TradePageTitle } from '@/components/trade/page-title';
import { TradeNote } from '@/components/trade/parts';
import { EnrollForm } from '@/components/trade/school/school-forms';
import { Alert } from '@/components/ui/alert';
import { PageFallback } from '@/components/ui/page-fallback';
import { requireSchool } from '@/lib/workspace/school';

export const metadata: Metadata = {
  title: 'Inscrire un élève — Nagaw Business',
};

async function Enroll({
  searchParams,
}: PageProps<'/espace/inscriptions/nouvelle'>) {
  const shop = await requireSchool();
  if (!shop) return null;
  const { organization, api } = shop;
  if (!roleHasPermission(organization.role, 'customers.manage'))
    return <Alert>Votre rôle ne permet pas d’inscrire un élève.</Alert>;
  const { eleve, parent } = await searchParams;
  const [school, people, list] = await Promise.all([
    api<SchoolDto>('/school'),
    api<CustomerDto[]>('/customers'),
    eleve ? api<RegistrationsDto>('/school/registrations') : null,
  ]);
  if (!school.ok || !people.ok || (list && !list.ok))
    return (
      <Alert tone="error">
        Formulaire indisponible :{' '}
        {[school, people, list]
          .flatMap((result) => (!result || result.ok ? [] : [result.message]))
          .join(' ')}
      </Alert>
    );
  const former = list?.ok
    ? list.data.former.find((pupil) => pupil.studentId === eleve)
    : undefined;
  if (eleve && !former) notFound();
  const { classes, months, month } = school.data;
  return (
    <>
      <TradePageTitle>
        {former ? 'Réinscrire' : 'Inscrire un élève'}
      </TradePageTitle>
      {classes.length === 0 ? (
        <Link href="/espace/classes">
          <TradeNote tone="neutral" icon="book">
            Ajoutez d’abord vos classes et leur mensualité.
          </TradeNote>
        </Link>
      ) : (
        <EnrollForm
          organizationId={organization.id}
          currency={organization.defaultCurrency}
          classes={classes}
          months={months}
          month={month}
          parents={people.data.map(({ id, name, phone }) => ({
            id,
            name,
            phone,
          }))}
          former={
            former && {
              studentId: former.studentId,
              name: `${former.firstName} ${former.lastName}`,
              parent: former.parent.name,
            }
          }
          initialParent={
            people.data.some((person) => person.id === parent)
              ? String(parent)
              : ''
          }
        />
      )}
    </>
  );
}

export default function EnrollPage(
  props: PageProps<'/espace/inscriptions/nouvelle'>,
) {
  return (
    <Suspense fallback={<PageFallback variant="form" />}>
      <Enroll {...props} />
    </Suspense>
  );
}
