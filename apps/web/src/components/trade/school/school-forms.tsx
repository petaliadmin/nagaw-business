'use client';

import {
  monthName,
  SCHOOL_SECTIONS,
  SECTION_LABELS,
  type PupilDto,
  type SchoolClassDto,
  type SchoolSettingsDto,
} from '@nagaw/shared';
import { useActionState, useId, useState } from 'react';
import {
  answerRegistration,
  enrollPupil,
  saveClass,
  savePupil,
  saveSchoolSettings,
} from '@/app/espace/classes/actions';
import { ActionForm } from '@/components/action-form';
import { CONTROL, FormField, SelectField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { buttonClasses } from '@/components/ui/button-styles';
import { initialFormState } from '@/lib/auth/form-state';
import { tradeMoney } from '../money';
import { TradeRow, TradeTag } from '../parts';
import { CustomerField, type PersonOption } from '../phones/customer-field';
import { OneTouch } from '../restaurant/meal-forms';
import { PupilLead } from './lead';

const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: monthName(`2026-${String(i + 1).padStart(2, '0')}`),
}));

export function SchoolSettingsForm({
  organizationId,
  settings,
}: {
  organizationId: string;
  settings: SchoolSettingsDto;
}) {
  const [state, action, pending] = useActionState(
    saveSchoolSettings,
    initialFormState,
  );
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <FormMessage state={state} />
      <SelectField
        label="Premier mois à payer"
        name="startMonth"
        defaultValue={String(settings.startMonth)}
        options={MONTHS}
        error={errors.startMonth}
      />
      <FormField
        label="Nombre de mois à payer"
        name="months"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={settings.months}
        error={errors.months}
      />
      <FormField
        label="À payer avant le…"
        name="dueDay"
        inputMode="numeric"
        autoComplete="off"
        hint="Le 5, par exemple : le 6, le mois est en retard."
        defaultValue={settings.dueDay}
        error={errors.dueDay}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer l’année
      </SubmitButton>
    </ActionForm>
  );
}

export function ClassForm({
  organizationId,
  schoolClass,
}: {
  organizationId: string;
  schoolClass?: SchoolClassDto;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(saveClass, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="classId" value={schoolClass?.id ?? ''} />
      <FormMessage state={state} />
      <FormField
        id={`${id}-nom`}
        label="Nom de la classe"
        name="name"
        maxLength={20}
        autoComplete="off"
        placeholder="CP"
        defaultValue={schoolClass?.name}
        error={errors.name}
      />
      <SelectField
        id={`${id}-niveau`}
        label="Niveau"
        name="section"
        defaultValue={schoolClass?.section ?? 'primary'}
        options={SCHOOL_SECTIONS.map((section) => ({
          value: section,
          label: SECTION_LABELS[section],
        }))}
        error={errors.section}
      />
      <FormField
        id={`${id}-mois`}
        label="Mensualité"
        name="monthlyFee"
        inputMode="numeric"
        autoComplete="off"
        hint={
          schoolClass
            ? 'Pour les prochains inscrits. Celle des élèves déjà là se change sur leur fiche.'
            : undefined
        }
        defaultValue={schoolClass?.monthlyFee}
        error={errors.monthlyFee}
      />
      <FormField
        id={`${id}-inscription`}
        label="Frais d’inscription (facultatif)"
        name="registrationFee"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={schoolClass?.registrationFee || ''}
        error={errors.registrationFee}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        {schoolClass ? 'Enregistrer la classe' : 'Ajouter la classe'}
      </SubmitButton>
      {schoolClass && schoolClass.pupils === 0 && (
        <SubmitButton
          variant="secondary"
          name="archived"
          value="1"
          pendingLabel="Retrait…"
        >
          Retirer cette classe
        </SubmitButton>
      )}
    </ActionForm>
  );
}

/** « Inscrire un élève »: who pays, the child, the class and its price. */
export function EnrollForm({
  organizationId,
  currency,
  classes,
  months,
  month,
  parents,
  former,
  initialParent = '',
}: {
  organizationId: string;
  currency: string;
  classes: SchoolClassDto[];
  months: string[];
  month: string;
  parents: PersonOption[];
  /** A child of the last year. */
  former?: { studentId: string; name: string; parent: string };
  initialParent?: string;
}) {
  const [state, action, pending] = useActionState(
    enrollPupil,
    initialFormState,
  );
  const [operationId] = useState(() => crypto.randomUUID());
  const [customerOperationId] = useState(() => crypto.randomUUID());
  const [customerId, setCustomerId] = useState(initialParent);
  const [classId, setClassId] = useState('');
  const errors = state.fieldErrors ?? {};
  const chosen = classes.find((item) => item.id === classId);
  const money = (amount: number) => tradeMoney(amount, currency);
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex w-full max-w-xl flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input
        type="hidden"
        name="customerOperationId"
        value={customerOperationId}
      />
      <FormMessage state={state} />
      {former ? (
        <>
          <input type="hidden" name="studentId" value={former.studentId} />
          <p className="text-[1.0625rem]">
            <b>{former.name}</b>, enfant de {former.parent}
          </p>
        </>
      ) : (
        <>
          <CustomerField
            label="Le parent qui paie"
            choose="Choisissez un parent"
            another="Nouveau parent…"
            customers={parents}
            value={customerId}
            onChange={setCustomerId}
            errors={errors}
          />
          <FormField
            label="Prénom de l’enfant"
            name="firstName"
            autoComplete="off"
            maxLength={60}
            error={errors.firstName}
          />
          <FormField
            label="Nom de l’enfant"
            name="lastName"
            autoComplete="off"
            maxLength={60}
            error={errors.lastName}
          />
        </>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="classe" className="font-semibold">
          Classe
        </label>
        <select
          id="classe"
          name="classId"
          value={classId}
          onChange={(event) => setClassId(event.currentTarget.value)}
          aria-invalid={errors.classId ? true : undefined}
          className={CONTROL}
        >
          <option value="" disabled>
            Choisissez
          </option>
          {classes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}, {money(item.monthlyFee)} par mois
            </option>
          ))}
        </select>
        {errors.classId && (
          <p className="font-medium text-danger-ink">Choisissez la classe</p>
        )}
      </div>
      {chosen && (
        <div
          // Another class, other prices.
          key={chosen.id}
          className="grid gap-[14px] sm:grid-cols-2"
        >
          <FormField
            label="Mensualité pour cet enfant"
            name="monthlyFee"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={chosen.monthlyFee}
            error={errors.monthlyFee}
          />
          <FormField
            label="Frais d’inscription"
            name="registrationFee"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={chosen.registrationFee}
            error={errors.registrationFee}
          />
        </div>
      )}
      <SelectField
        label="Premier mois à payer"
        name="firstMonth"
        defaultValue={month}
        options={months.map((value) => ({ value, label: monthName(value) }))}
        error={errors.firstMonth}
      />
      <SubmitButton variant="gold" pendingLabel="Inscription…">
        Inscrire l’élève
      </SubmitButton>
      <SubmitButton
        variant="secondary"
        name="pending"
        value="1"
        pendingLabel="Enregistrement…"
      >
        Garder « À valider »
      </SubmitButton>
    </ActionForm>
  );
}

export function RegistrationAnswer({
  organizationId,
  pupil,
}: {
  organizationId: string;
  pupil: PupilDto;
}) {
  const answer = (status: string, words: string, look: string) => (
    <OneTouch
      action={answerRegistration}
      organizationId={organizationId}
      fields={{ enrollmentId: pupil.enrollmentId, status }}
      className={look}
      label={`${words} l’inscription de ${pupil.firstName} ${pupil.lastName}`}
    >
      {words}
    </OneTouch>
  );
  return (
    <span className="flex flex-wrap gap-[8px]">
      {answer('active', 'Valider', buttonClasses('primary'))}
      {answer('cancelled', 'Refuser', buttonClasses('secondary'))}
    </span>
  );
}

/** A child of the family: the class, the price, the last month. */
export function PupilRows({
  organizationId,
  pupils,
  classes,
  months,
  currency,
  canEdit,
}: {
  organizationId: string;
  pupils: PupilDto[];
  classes: { id: string; name: string }[];
  months: string[];
  currency: string;
  canEdit: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const pupil = pupils.find((item) => item.enrollmentId === open);
  return (
    <>
      <ul aria-label="Enfants">
        {pupils.map((item) => {
          const row = (
            <TradeRow
              lead={<PupilLead pupil={item} />}
              title={item.firstName}
              detail={
                item.lastMonth
                  ? `${item.class.name}, jusqu’à ${monthName(item.lastMonth)}`
                  : item.class.name
              }
            >
              <span className="flex flex-col items-end gap-[3px]">
                {tradeMoney(item.monthlyFee, currency)}
                {item.status === 'pending' && (
                  <TradeTag tone="warning">À valider</TradeTag>
                )}
              </span>
            </TradeRow>
          );
          return (
            <li key={item.enrollmentId}>
              {canEdit ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setOpen(item.enrollmentId)}
                  className="block w-full"
                >
                  {row}
                </button>
              ) : (
                row
              )}
            </li>
          );
        })}
      </ul>
      <BottomSheet
        open={Boolean(pupil)}
        title={pupil ? `${pupil.firstName} ${pupil.lastName}` : ''}
        onClose={() => setOpen(null)}
      >
        {pupil && (
          <PupilForm
            key={pupil.enrollmentId}
            organizationId={organizationId}
            pupil={pupil}
            classes={classes}
            months={months}
          />
        )}
      </BottomSheet>
    </>
  );
}

function PupilForm({
  organizationId,
  pupil,
  classes,
  months,
}: {
  organizationId: string;
  pupil: PupilDto;
  classes: { id: string; name: string }[];
  months: string[];
}) {
  const id = useId();
  const [state, action, pending] = useActionState(savePupil, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="enrollmentId" value={pupil.enrollmentId} />
      <FormMessage state={state} />
      <FormField
        id={`${id}-prenom`}
        label="Prénom"
        name="firstName"
        maxLength={60}
        autoComplete="off"
        defaultValue={pupil.firstName}
        error={errors.firstName}
      />
      <FormField
        id={`${id}-nom`}
        label="Nom"
        name="lastName"
        maxLength={60}
        autoComplete="off"
        defaultValue={pupil.lastName}
        error={errors.lastName}
      />
      <SelectField
        id={`${id}-classe`}
        label="Classe"
        name="classId"
        defaultValue={pupil.class.id}
        options={classes.map((item) => ({ value: item.id, label: item.name }))}
        error={errors.classId}
      />
      <FormField
        id={`${id}-mois`}
        label="Mensualité"
        name="monthlyFee"
        inputMode="numeric"
        autoComplete="off"
        hint="Les mois déjà payés gardent leur prix."
        defaultValue={pupil.monthlyFee}
        error={errors.monthlyFee}
      />
      <SelectField
        id={`${id}-dernier`}
        label="Dernier mois à payer"
        name="lastMonth"
        defaultValue={pupil.lastMonth ?? ''}
        options={[
          { value: '', label: 'Reste toute l’année' },
          ...months
            .filter((month) => month >= pupil.firstMonth)
            .map((month) => ({
              value: month,
              label: `Part après ${monthName(month)}`,
            })),
        ]}
        error={errors.lastMonth}
      />
      <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
    </ActionForm>
  );
}
