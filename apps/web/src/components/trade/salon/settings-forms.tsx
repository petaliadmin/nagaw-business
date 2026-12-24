'use client';

import { type SalonSettingsDto, type StaffDto } from '@nagaw/shared';
import { useActionState, useState, type ReactNode } from 'react';
import {
  saveSalonSettings,
  saveStaff,
} from '@/app/espace/commandes/salon-actions';
import { ActionForm } from '@/components/action-form';
import { FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { initialFormState } from '@/lib/auth/form-state';

function SettingsForm({
  organizationId,
  label,
  children,
}: {
  organizationId: string;
  label: string;
  children: (errors: Record<string, string>) => ReactNode;
}) {
  const [state, action, pending] = useActionState(
    saveSalonSettings,
    initialFormState,
  );
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <FormMessage state={state} />
      {children(state.fieldErrors ?? {})}
      <SubmitButton pendingLabel="Enregistrement…">{label}</SubmitButton>
    </ActionForm>
  );
}

interface SettingsProps {
  organizationId: string;
  settings: SalonSettingsDto;
}

export function HoursForm({ organizationId, settings }: SettingsProps) {
  return (
    <SettingsForm
      organizationId={organizationId}
      label="Enregistrer les horaires"
    >
      {(errors) => (
        <div className="grid grid-cols-2 gap-3">
          <FormField
            label="Ouverture"
            name="opensAt"
            type="time"
            defaultValue={settings.opensAt}
            error={errors.opensAt}
          />
          <FormField
            label="Fermeture"
            name="closesAt"
            type="time"
            defaultValue={settings.closesAt}
            error={errors.closesAt}
          />
        </div>
      )}
    </SettingsForm>
  );
}

export function ReturnForm({ organizationId, settings }: SettingsProps) {
  return (
    <SettingsForm organizationId={organizationId} label="Enregistrer">
      {(errors) => (
        <FormField
          label="Rappeler après combien de semaines"
          name="returnAfterWeeks"
          inputMode="numeric"
          hint="Pour une cliente que vous connaissez encore peu. Après trois visites, c’est son propre rythme qui compte."
          defaultValue={String(settings.returnAfterWeeks)}
          error={errors.returnAfterWeeks}
        />
      )}
    </SettingsForm>
  );
}

export function LoyaltyForm({ organizationId, settings }: SettingsProps) {
  return (
    <SettingsForm organizationId={organizationId} label="Enregistrer la carte">
      {(errors) => (
        <>
          <FormField
            label="Visites pour remplir la carte"
            name="loyaltyVisits"
            inputMode="numeric"
            hint="Laissez vide pour ne pas avoir de carte."
            defaultValue={String(settings.loyaltyVisits ?? '')}
            placeholder="10"
            error={errors.loyaltyVisits}
          />
          <FormField
            label="Ce que vous offrez"
            name="loyaltyReward"
            maxLength={60}
            defaultValue={settings.loyaltyReward}
            placeholder="Un soin offert"
            error={errors.loyaltyReward}
          />
        </>
      )}
    </SettingsForm>
  );
}

/** Add someone, or change her name and share. */
export function StaffForm({
  organizationId,
  person,
}: {
  organizationId: string;
  person?: StaffDto;
}) {
  const [state, action, pending] = useActionState(saveStaff, initialFormState);
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  // Someone added: the form starts again for the next one.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.status === 'success' && !person)
      setOperationId(crypto.randomUUID());
  }
  const errors = state.fieldErrors ?? {};
  const at = person?.id ?? 'nouvelle';
  return (
    <ActionForm
      key={person ? undefined : operationId}
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="staffId" value={person?.id ?? ''} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <FormMessage state={state} />
      <FormField
        id={`nom-${at}`}
        label="Prénom"
        name="name"
        maxLength={60}
        autoComplete="off"
        defaultValue={person?.name ?? ''}
        error={errors.name}
      />
      <FormField
        id={`part-${at}`}
        label="Sa part sur les prestations, en %"
        name="commission"
        inputMode="decimal"
        autoComplete="off"
        hint="Laissez 0 si elle a un salaire fixe. Un rendez-vous déjà payé garde son ancienne part."
        defaultValue={String(
          (person?.commissionBasisPoints ?? 0) / 100,
        ).replace('.', ',')}
        error={errors.commissionBasisPoints}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        {person ? 'Enregistrer' : 'Ajouter à l’équipe'}
      </SubmitButton>
      {person && (
        <button
          type="submit"
          name="archive"
          value={person.status === 'active' ? 'archived' : 'active'}
          disabled={pending}
          className="min-h-[44px] self-start font-bold underline"
        >
          {person.status === 'active'
            ? 'Elle ne travaille plus ici'
            : 'Elle est revenue'}
        </button>
      )}
    </ActionForm>
  );
}
