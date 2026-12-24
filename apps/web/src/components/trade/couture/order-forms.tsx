'use client';

import type { OrderDto } from '@nagaw/shared';
import dynamic from 'next/dynamic';
import { useActionState, useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { SheetLoading } from '@/components/contacts/contact-actions';
import { FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { setFitting } from '@/app/espace/commandes/workshop-actions';
import { initialFormState } from '@/lib/auth/form-state';
import { PAGE_ACTION, PageAction } from '../parts';
import { TradeIcon } from '../trade-icon';

// Loaded when the sheet opens: the page stays light (performance budget).
const DeliverForm = dynamic(
  () =>
    import('@/app/espace/commandes/[id]/order-actions').then(
      (mod) => mod.DeliverForm,
    ),
  { ssr: false, loading: SheetLoading },
);

/** « Remettre la tenue »: the gold button once it is ready. */
export function HandOver(props: {
  organizationId: string;
  order: OrderDto;
  currency: string;
  canCredit: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageAction>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={PAGE_ACTION}
        >
          <TradeIcon name="ok" stroke={2.6} />
          Remettre la tenue
        </button>
      </PageAction>
      <BottomSheet
        open={open}
        title="Remettre la tenue"
        onClose={() => setOpen(false)}
      >
        <DeliverForm {...props} />
      </BottomSheet>
    </>
  );
}

/** The day of the fitting; an empty day removes it. */
export function FittingForm({
  organizationId,
  order,
}: {
  organizationId: string;
  order: OrderDto;
}) {
  const [state, action, pending] = useActionState(setFitting, initialFormState);
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-col gap-3"
      noValidate
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="orderId" value={order.id} />
      <FormMessage state={state} />
      <div className="grid grid-cols-2 gap-3">
        <FormField
          label="Jour"
          name="fittingOn"
          type="date"
          defaultValue={order.fitting?.on ?? ''}
          error={state.fieldErrors?.['fitting.on']}
        />
        <FormField
          label="Heure (facultatif)"
          name="fittingTime"
          type="time"
          defaultValue={order.fitting?.time ?? ''}
          error={state.fieldErrors?.['fitting.time']}
        />
      </div>
      <p className="text-ink-muted">Sans jour, l’essayage est retiré.</p>
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer l’essayage
      </SubmitButton>
    </ActionForm>
  );
}
