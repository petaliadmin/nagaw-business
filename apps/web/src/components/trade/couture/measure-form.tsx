'use client';

import type { Measures } from '@nagaw/shared';
import { useActionState, useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { saveMeasurement } from '@/app/espace/commandes/workshop-actions';
import { initialFormState } from '@/lib/auth/form-state';
import { PAGE_ACTION, PageAction } from '../parts';
import { TradeIcon } from '../trade-icon';
import { MeasureFields } from './silhouette';

/** The measurements of a customer: saved, they add to the ones before. */
export function MeasureForm({
  organizationId,
  customerId,
  initial,
}: {
  organizationId: string;
  customerId: string;
  initial: Measures;
}) {
  const [state, action, pending] = useActionState(
    saveMeasurement,
    initialFormState,
  );
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
      // Another figure, another measurement.
      onChange={() => setOperationId(crypto.randomUUID())}
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <FormMessage state={state} />
      <MeasureFields initial={initial} errors={state.fieldErrors} />
      {state.fieldErrors?.measures && (
        <p className="font-medium text-danger-ink">
          {state.fieldErrors.measures}
        </p>
      )}
      <FormField
        label="Note (facultatif)"
        name="note"
        placeholder="Épaule droite plus basse…"
        maxLength={200}
        autoComplete="off"
      />
      <PageAction>
        <button type="submit" disabled={pending} className={PAGE_ACTION}>
          <TradeIcon name="ok" stroke={2.6} />
          {pending ? 'Enregistrement…' : 'Enregistrer les mesures'}
        </button>
      </PageAction>
    </ActionForm>
  );
}
