'use client';

import {
  PRESCRIPTION_PHOTOS_MAX,
  type ClaimDto,
  type InsurerDto,
  type PrescriptionDto,
} from '@nagaw/shared';
import Link from 'next/link';
import { useActionState, useId, useState } from 'react';
import { useTypedEarly } from '@/lib/use-typed-early';
import {
  addPrescriptionPhoto,
  cancelPrescription,
  removePrescriptionPhoto,
  saveInsurer,
  savePrescription,
  servePrescription,
  settleClaims,
  shareWithInsurance,
} from '@/app/espace/ordonnances/actions';
import { MoneyInFields } from '@/app/espace/commandes/money-in-fields';
import { ActionForm } from '@/components/action-form';
import { PhotoField } from '@/components/catalog/photo-field';
import { CONTROL, FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { initialFormState } from '@/lib/auth/form-state';
import { tradeMoney } from '../money';
import { BigAmount, Chip, PAGE_ACTION, PageAction } from '../parts';
import { CustomerField, type PersonOption } from '../phones/customer-field';
import { OneTouch } from '../restaurant/meal-forms';
import { TradeIcon } from '../trade-icon';

export interface Medicine {
  id: string;
  name: string;
  price: number;
}
interface Line {
  productId: string;
  label: string;
  quantity: number;
}

const plain = (words: string) =>
  words.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const SHOWN = 6;
const STEP =
  'flex size-[44px] shrink-0 items-center justify-center rounded-[22px] border-2 border-ink disabled:opacity-40';

/** The medicines of the prescription: found by name, counted by touch. */
function MedicinesField({
  medicines,
  lines,
  onChange,
  currency,
  error,
}: {
  medicines: Medicine[];
  lines: Line[];
  onChange: (lines: Line[]) => void;
  currency: string;
  error?: string;
}) {
  const id = useId();
  const [q, setQ] = useState('');
  const keepTyped = useTypedEarly(setQ);
  const words = plain(q).split(/\s+/).filter(Boolean);
  const found =
    words.length === 0
      ? []
      : medicines
          .filter(
            (item) =>
              !lines.some((line) => line.productId === item.id) &&
              words.every((word) => plain(item.name).includes(word)),
          )
          .slice(0, SHOWN);
  const count = (productId: string, by: number) =>
    onChange(
      lines.flatMap((line) =>
        line.productId !== productId
          ? [line]
          : line.quantity + by < 1
            ? []
            : [{ ...line, quantity: line.quantity + by }],
      ),
    );
  return (
    <div className="flex flex-col gap-[10px]">
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          lines.map(({ productId, quantity }) => ({ productId, quantity })),
        )}
      />
      {lines.length > 0 && (
        <ul aria-label="Médicaments de l’ordonnance">
          {lines.map((line) => (
            <li
              key={line.productId}
              className="flex min-h-[60px] items-center gap-[8px] border-b border-line py-[7px]"
            >
              <b className="min-w-0 flex-1 text-[1.0625rem] break-words">
                {line.label}
              </b>
              <button
                type="button"
                onClick={() => count(line.productId, -1)}
                aria-label={
                  line.quantity === 1
                    ? `Retirer ${line.label}`
                    : `Une boîte de moins de ${line.label}`
                }
                className={STEP}
              >
                <TradeIcon name={line.quantity === 1 ? 'cross' : 'minus'} />
              </button>
              <span
                aria-live="polite"
                className="min-w-[24px] text-center text-[1.125rem] font-bold tabular-nums"
              >
                {line.quantity}
              </span>
              <button
                type="button"
                onClick={() => count(line.productId, 1)}
                aria-label={`Une boîte de plus de ${line.label}`}
                className={STEP}
              >
                <TradeIcon name="plus" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-q`} className="font-semibold">
          Ajouter un médicament
        </label>
        <input
          ref={keepTyped}
          id={`${id}-q`}
          type="search"
          value={q}
          onChange={(event) => setQ(event.currentTarget.value)}
          // « Entrée » chooses, it does not send the form.
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            if (found.length === 1) add(found[0]!);
          }}
          autoComplete="off"
          placeholder="Son nom"
          aria-invalid={error ? true : undefined}
          className={CONTROL}
        />
        {error && <p className="font-medium text-danger-ink">{error}</p>}
      </div>
      <div aria-live="polite">
        {words.length > 0 && found.length === 0 && (
          <p>Aucun médicament ne correspond. Ajoutez-le d’abord au stock.</p>
        )}
        {found.length > 0 && (
          <ul aria-label="Médicaments trouvés">
            {found.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => add(item)}
                  className="flex min-h-[52px] w-full items-center justify-between gap-[12px] border-b border-line text-left"
                >
                  <b className="min-w-0 break-words">
                    <span className="sr-only">Ajouter </span>
                    {item.name}
                  </b>
                  <span className="shrink-0">
                    {tradeMoney(item.price, currency)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
  function add(item: Medicine) {
    onChange([...lines, { productId: item.id, label: item.name, quantity: 1 }]);
    setQ('');
  }
}

/** « Recevoir une ordonnance », and to correct one. */
export function PrescriptionForm({
  organizationId,
  currency,
  medicines,
  patients,
  today,
  prescription,
  initialPatient = '',
}: {
  organizationId: string;
  currency: string;
  medicines: Medicine[];
  patients: PersonOption[];
  today: string;
  prescription?: PrescriptionDto;
  initialPatient?: string;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(
    savePrescription,
    initialFormState,
  );
  const [operationId] = useState(() => crypto.randomUUID());
  const [customerOperationId] = useState(() => crypto.randomUUID());
  const [customerId, setCustomerId] = useState(initialPatient);
  const [lines, setLines] = useState<Line[]>(prescription?.lines ?? []);
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex w-full max-w-xl flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input
        type="hidden"
        name="prescriptionId"
        value={prescription?.id ?? ''}
      />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input
        type="hidden"
        name="customerOperationId"
        value={customerOperationId}
      />
      <FormMessage state={state} />
      {!prescription && (
        <CustomerField
          label="Le patient"
          choose="Choisissez un patient"
          another="Nouveau patient…"
          customers={patients}
          value={customerId}
          onChange={setCustomerId}
          errors={errors}
        />
      )}
      <MedicinesField
        medicines={medicines}
        lines={lines}
        onChange={setLines}
        currency={currency}
        error={errors.lines}
      />
      <FormField
        id={`${id}-docteur`}
        label="Le docteur (facultatif)"
        name="prescriber"
        maxLength={80}
        autoComplete="off"
        placeholder="Dr Sall"
        defaultValue={prescription?.prescriber}
        error={errors.prescriber}
      />
      <FormField
        id={`${id}-jour`}
        label="Écrite le (facultatif)"
        name="prescribedOn"
        type="date"
        max={today}
        defaultValue={prescription?.prescribedOn ?? ''}
        error={errors.prescribedOn}
      />
      <SubmitButton
        variant={prescription ? 'primary' : 'gold'}
        pendingLabel="Enregistrement…"
      >
        {prescription ? 'Enregistrer' : 'Recevoir l’ordonnance'}
      </SubmitButton>
    </ActionForm>
  );
}

/** The photo of the paper: seen by those who serve, never public. */
export function PrescriptionPhotos({
  organizationId,
  prescription,
  canEdit,
}: {
  organizationId: string;
  prescription: PrescriptionDto;
  canEdit: boolean;
}) {
  const [added, add, adding] = useActionState(
    addPrescriptionPhoto,
    initialFormState,
  );
  // A photo saved: the field starts again for the next one.
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState(added);
  if (seen !== added) {
    setSeen(added);
    if (added.status === 'success') setRound(round + 1);
  }
  return (
    <div className="flex flex-col gap-[14px]">
      {prescription.photos.map(({ id }, index) => (
        <div
          key={id}
          className="flex items-center justify-between gap-[12px] border-b border-line"
        >
          <span className="font-semibold">Photo {index + 1}</span>
          <OneTouch
            action={removePrescriptionPhoto}
            organizationId={organizationId}
            fields={{ prescriptionId: prescription.id, photoId: id }}
            className="min-h-[44px] font-bold text-danger-ink"
            label={`Retirer la photo ${index + 1}`}
          >
            Retirer
          </OneTouch>
        </div>
      ))}
      {canEdit && prescription.photos.length < PRESCRIPTION_PHOTOS_MAX && (
        <ActionForm
          key={round}
          action={add}
          pending={adding}
          encType="multipart/form-data"
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="organizationId" value={organizationId} />
          <input type="hidden" name="prescriptionId" value={prescription.id} />
          <FormMessage state={added} />
          <PhotoField
            legend="Photo de l’ordonnance"
            removable={false}
            error={added.fieldErrors?.photo}
          />
          <SubmitButton pendingLabel="Envoi…">
            Enregistrer la photo
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

const SHARES = [100, 80, 70, 50];

/** Who insures the patient, and for how much. */
export function InsuranceForm({
  organizationId,
  prescription,
  insurers,
}: {
  organizationId: string;
  prescription: PrescriptionDto;
  insurers: InsurerDto[];
}) {
  const id = useId();
  const [state, action, pending] = useActionState(
    shareWithInsurance,
    initialFormState,
  );
  const [insurerId, setInsurerId] = useState(prescription.insurer?.id ?? '');
  const [percent, setPercent] = useState(String(prescription.coveragePercent));
  const errors = state.fieldErrors ?? {};
  if (insurers.length === 0)
    return (
      <p>
        Ajoutez d’abord l’assurance dans{' '}
        <Link href="/espace/assurances" className="font-bold text-trade-link">
          Assurances
        </Link>
        .
      </p>
    );
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="prescriptionId" value={prescription.id} />
      <FormMessage state={state} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-assurance`} className="font-semibold">
          Assurance
        </label>
        <select
          id={`${id}-assurance`}
          name="insurerId"
          value={insurerId}
          onChange={(event) => {
            const chosen = event.currentTarget.value;
            setInsurerId(chosen);
            const usual = insurers.find((item) => item.id === chosen);
            setPercent(String(usual?.coveragePercent ?? 0));
          }}
          className={CONTROL}
        >
          <option value="">Aucune, le patient paie tout</option>
          {insurers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      {insurerId !== '' && (
        <>
          <div
            role="group"
            aria-label="Part de l’assurance"
            className="flex flex-wrap gap-[8px]"
          >
            {SHARES.map((share) => (
              <Chip
                key={share}
                chosen={percent === String(share)}
                onClick={() => setPercent(String(share))}
                className="px-[13px]"
              >
                {share} %
              </Chip>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-part`} className="font-semibold">
              Part de l’assurance, en %
            </label>
            <input
              id={`${id}-part`}
              name="coveragePercent"
              inputMode="numeric"
              autoComplete="off"
              value={percent}
              onChange={(event) => setPercent(event.currentTarget.value)}
              aria-invalid={errors.coveragePercent ? true : undefined}
              className={CONTROL}
            />
            {errors.coveragePercent && (
              <p className="font-medium text-danger-ink">
                {errors.coveragePercent}
              </p>
            )}
          </div>
          <FormField
            id={`${id}-numero`}
            label="Numéro de l’assuré (facultatif)"
            name="policyNumber"
            maxLength={40}
            autoComplete="off"
            defaultValue={prescription.policyNumber}
            error={errors.policyNumber}
          />
        </>
      )}
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer le partage
      </SubmitButton>
    </ActionForm>
  );
}

/** « Encaisser 3 600 F »: the medicines leave with the money. */
export function ServeForm({
  organizationId,
  prescription,
  currency,
}: {
  organizationId: string;
  prescription: PrescriptionDto;
  currency: string;
}) {
  const [state, action, pending] = useActionState(
    servePrescription,
    initialFormState,
  );
  const [operationId] = useState(() => crypto.randomUUID());
  const { patientShare, total } = prescription;
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="prescriptionId" value={prescription.id} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input type="hidden" name="expectedTotal" value={total} />
      <input type="hidden" name="free" value={patientShare === 0 ? '1' : ''} />
      <FormMessage state={state} />
      {patientShare > 0 && (
        <MoneyInFields
          prefix="share"
          legend="Le patient paie comment ?"
          errors={{ 'share.provider': errors['payment.provider'] ?? '' }}
        />
      )}
      <PageAction>
        <button type="submit" disabled={pending} className={PAGE_ACTION}>
          <TradeIcon name="till" stroke={2.6} />
          {pending
            ? 'Enregistrement…'
            : patientShare > 0
              ? `Encaisser ${tradeMoney(patientShare, currency)}`
              : 'Servir'}
        </button>
      </PageAction>
    </ActionForm>
  );
}

export function CancelForm({
  organizationId,
  prescriptionId,
}: {
  organizationId: string;
  prescriptionId: string;
}) {
  return (
    <OneTouch
      action={cancelPrescription}
      organizationId={organizationId}
      fields={{ prescriptionId }}
      className="min-h-[44px] self-start text-[1.0625rem] font-bold text-danger-ink"
    >
      Annuler cette ordonnance
    </OneTouch>
  );
}

// --- The insurances ---------------------------------------------------------------

export function InsurerForm({
  organizationId,
  insurer,
}: {
  organizationId: string;
  insurer?: InsurerDto;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(
    saveInsurer,
    initialFormState,
  );
  const [operationId] = useState(() => crypto.randomUUID());
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="insurerId" value={insurer?.id ?? ''} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <FormMessage state={state} />
      {!insurer && (
        <>
          <FormField
            id={`${id}-nom`}
            label="Nom de l’assurance ou de l’IPM"
            name="name"
            maxLength={120}
            autoComplete="off"
            error={errors.name}
          />
          <FormField
            id={`${id}-tel`}
            label="Téléphone (facultatif)"
            name="phone"
            type="tel"
            autoComplete="off"
            error={errors.phone}
          />
        </>
      )}
      <FormField
        id={`${id}-part`}
        label="Ce qu’elle paie d’habitude, en %"
        name="coveragePercent"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={insurer?.coveragePercent ?? 80}
        error={errors.coveragePercent}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        {insurer ? 'Enregistrer' : 'Ajouter l’assurance'}
      </SubmitButton>
    </ActionForm>
  );
}

/** The files the insurance just paid, touched one by one or all. */
export function SettleForm({
  organizationId,
  insurerId,
  claims,
  currency,
}: {
  organizationId: string;
  insurerId: string;
  claims: ClaimDto[];
  currency: string;
}) {
  const [state, action, pending] = useActionState(
    settleClaims,
    initialFormState,
  );
  const [operationId] = useState(() => crypto.randomUUID());
  const [chosen, setChosen] = useState(() => claims.map((c) => c.saleId));
  const amount = claims
    .filter((claim) => chosen.includes(claim.saleId))
    .reduce((sum, claim) => sum + claim.amount, 0);
  const all = chosen.length === claims.length;
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="insurerId" value={insurerId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input type="hidden" name="saleIds" value={JSON.stringify(chosen)} />
      <FormMessage state={state} />
      <div aria-live="polite">
        <p className="font-semibold">
          {all
            ? 'Elle vous doit'
            : `${chosen.length} ${chosen.length > 1 ? 'dossiers choisis' : 'dossier choisi'}`}
        </p>
        <BigAmount>{tradeMoney(amount, currency)}</BigAmount>
      </div>
      {claims.length > 1 && (
        <button
          type="button"
          onClick={() => setChosen(all ? [] : claims.map((c) => c.saleId))}
          className="min-h-[44px] self-start font-bold text-trade-link"
        >
          {all ? 'Tout enlever' : 'Tout choisir'}
        </button>
      )}
      <ul aria-label="Dossiers à payer">
        {claims.map((claim) => {
          const on = chosen.includes(claim.saleId);
          return (
            <li key={claim.saleId}>
              <label className="flex min-h-[60px] items-center gap-[12px] border-b border-line py-[7px]">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() =>
                    setChosen(
                      on
                        ? chosen.filter((item) => item !== claim.saleId)
                        : [...chosen, claim.saleId],
                    )
                  }
                  className="size-6 shrink-0 accent-trade"
                />
                <span className="min-w-0 flex-1">
                  <b className="block text-[1.0625rem] break-words">
                    {claim.patient}
                  </b>
                  <span className="text-[0.9375rem] text-ink-muted">
                    Ticket {claim.saleNumber}
                    {claim.policyNumber && `, assuré ${claim.policyNumber}`}
                  </span>
                </span>
                <b className="shrink-0 text-[1.0625rem] tabular-nums">
                  {tradeMoney(claim.amount, currency)}
                </b>
              </label>
            </li>
          );
        })}
      </ul>
      <MoneyInFields
        prefix="claims"
        legend="Elle a payé comment ?"
        errors={{ 'claims.provider': errors['payment.provider'] ?? '' }}
      />
      <PageAction>
        <button
          type="submit"
          disabled={pending || chosen.length === 0}
          className={PAGE_ACTION}
        >
          <TradeIcon name="ok" stroke={2.8} />
          {pending
            ? 'Enregistrement…'
            : chosen.length === 0
              ? 'Choisir un dossier'
              : `Reçu ${tradeMoney(amount, currency)}`}
        </button>
      </PageAction>
    </ActionForm>
  );
}
