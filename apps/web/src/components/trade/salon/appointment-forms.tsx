'use client';

import {
  DEFAULT_DURATION,
  type OrderDto,
  type SalonSettingsDto,
} from '@nagaw/shared';
import dynamic from 'next/dynamic';
import { useActionState, useState } from 'react';
import {
  changeLines,
  moveAppointment,
} from '@/app/espace/commandes/salon-actions';
import { ActionForm } from '@/components/action-form';
import { SheetLoading } from '@/components/contacts/contact-actions';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { initialFormState } from '@/lib/auth/form-state';
import { tradeMoney } from '../money';
import { PAGE_ACTION, PageAction } from '../parts';
import { TradeIcon } from '../trade-icon';
import {
  LinesField,
  LinesInput,
  linesOfOrder,
  linesProblem,
  type SalonOffer,
} from './lines-field';
import { SlotField, type Slot } from './slot-field';

// Loaded when the sheet opens: the page stays light (performance budget).
const DeliverForm = dynamic(
  () =>
    import('@/app/espace/commandes/[id]/order-actions').then(
      (mod) => mod.DeliverForm,
    ),
  { ssr: false, loading: SheetLoading },
);

function Hidden({
  organizationId,
  order,
}: {
  organizationId: string;
  order: OrderDto;
}) {
  return (
    <>
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="orderId" value={order.id} />
    </>
  );
}

/** « Encaisser 23 000 F »: the gold button once she is served. */
export function TakePayment(props: {
  organizationId: string;
  order: OrderDto;
  currency: string;
  canCredit: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { remaining } = props.order;
  return (
    <>
      <PageAction>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={PAGE_ACTION}
        >
          <TradeIcon name={remaining > 0 ? 'till' : 'ok'} stroke={2.6} />
          {remaining > 0
            ? `Encaisser ${tradeMoney(remaining, props.currency)}`
            : 'Terminer'}
        </button>
      </PageAction>
      <BottomSheet
        open={open}
        title={remaining > 0 ? 'Encaisser' : 'Terminer'}
        onClose={() => setOpen(false)}
      >
        <DeliverForm
          {...props}
          submitLabel={remaining > 0 ? 'Encaisser' : 'Terminer'}
        />
      </BottomSheet>
    </>
  );
}

/** Another day, another hour, someone else. */
export function MoveForm({
  organizationId,
  order,
  today,
  now,
  staff,
  settings,
}: {
  organizationId: string;
  order: OrderDto;
  today: string;
  now: string;
  staff: { id: string; name: string }[];
  settings: Pick<SalonSettingsDto, 'opensAt' | 'closesAt'>;
}) {
  const [state, action, pending] = useActionState(
    moveAppointment,
    initialFormState,
  );
  const [slot, setSlot] = useState<Slot>({
    day: order.dueOn,
    time: order.dueTime ?? '',
    staffId: order.staff?.id ?? '',
    minutes: order.durationMinutes ?? DEFAULT_DURATION,
  });
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <Hidden organizationId={organizationId} order={order} />
      <SlotField
        value={slot}
        onChange={setSlot}
        today={today}
        now={now}
        // Someone who left the team keeps her past appointments.
        staff={
          order.staff && !staff.some((p) => p.id === order.staff!.id)
            ? [...staff, order.staff]
            : staff
        }
        settings={settings}
        ignoreOrderId={order.id}
        errors={state.fieldErrors}
      />
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Enregistrement…">
        Déplacer le rendez-vous
      </SubmitButton>
    </ActionForm>
  );
}

/** What changed once she was in the chair: more, less, another price. */
export function ChangeLinesForm({
  organizationId,
  order,
  currency,
  offers,
}: {
  organizationId: string;
  order: OrderDto;
  currency: string;
  offers: SalonOffer[];
}) {
  const [state, action, pending] = useActionState(
    changeLines,
    initialFormState,
  );
  const [lines, setLines] = useState(() => linesOfOrder(order));
  const problem = linesProblem(lines, currency);
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <Hidden organizationId={organizationId} order={order} />
      <LinesInput lines={lines} currency={currency} />
      <LinesField
        offers={offers}
        lines={lines}
        currency={currency}
        onChange={setLines}
      />
      <p role="status" className="font-medium text-danger-ink empty:hidden">
        {problem}
      </p>
      <FormMessage state={state} />
      {!problem && (
        <SubmitButton pendingLabel="Enregistrement…">
          Enregistrer les prestations
        </SubmitButton>
      )}
    </ActionForm>
  );
}
