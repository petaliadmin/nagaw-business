'use client';

import { type DeliveryProgress } from '@nagaw/shared';
import { useActionState, useState } from 'react';
import {
  cancelDelivery,
  completeDelivery,
  orderFromQuote,
  saveDelivery,
  stopOrder,
} from '@/app/espace/chantiers/actions';
import { ActionForm } from '@/components/action-form';
import { CONTROL, FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { initialFormState } from '@/lib/auth/form-state';
import { goodsWords, quantityOf, quantityText } from '@/lib/hardware';
import { PAGE_ACTION, PageAction } from '../parts';
import { TradeIcon, type TradeIconName } from '../trade-icon';
import { SignatureField } from './signature';

/** The gold button of a page, that opens what it needs to know. */
export function SheetAction({
  label,
  title = label,
  icon,
  children,
}: {
  label: string;
  title?: string;
  icon: TradeIconName;
  children: React.ReactNode;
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
          <TradeIcon name={icon} stroke={2.6} />
          {label}
        </button>
      </PageAction>
      <BottomSheet open={open} title={title} onClose={() => setOpen(false)}>
        {children}
      </BottomSheet>
    </>
  );
}

/** « Il accepte »: where and when, then the quote is an order. */
export function AcceptQuoteForm({
  organizationId,
  quoteId,
  today,
  address,
}: {
  organizationId: string;
  quoteId: string;
  today: string;
  address: string;
}) {
  const [state, action, pending] = useActionState(
    orderFromQuote,
    initialFormState,
  );
  const [operationId] = useState(() => crypto.randomUUID());
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="quoteId" value={quoteId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <FormMessage state={state} />
      <FormField
        label="Livraison à partir du"
        name="dueOn"
        type="date"
        min={today}
        defaultValue={today}
        error={errors.dueOn}
      />
      <FormField
        label="Adresse du chantier (facultatif)"
        name="deliveryAddress"
        maxLength={200}
        autoComplete="off"
        hint="Laissez vide si le client vient chercher."
        defaultValue={address.slice(0, 200)}
        error={errors.deliveryAddress}
      />
      <FormField
        label="Repère (facultatif)"
        name="deliveryLandmark"
        maxLength={200}
        autoComplete="off"
        placeholder="Près du château d’eau"
        error={errors.deliveryLandmark}
      />
      <FormField
        label="Téléphone sur place (facultatif)"
        name="deliveryPhone"
        type="tel"
        inputMode="tel"
        maxLength={30}
        autoComplete="off"
        error={errors.deliveryPhone}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        Le client accepte
      </SubmitButton>
    </ActionForm>
  );
}

/** What goes in the truck: everything left, unless changed. */
export function LoadForm({
  organizationId,
  orderId,
  delivery,
  rows,
  today,
  firstDay,
}: {
  organizationId: string;
  orderId: string;
  /** Absent for a new one. */
  delivery?: { id: string; plannedOn: string; note: string };
  /** `most`: what may be loaded here; `loaded`: what is proposed. */
  rows: (Pick<DeliveryProgress, 'key' | 'label' | 'unit'> & {
    most: number;
    loaded: number;
  })[];
  today: string;
  firstDay: string;
}) {
  const [state, action, pending] = useActionState(
    saveDelivery,
    initialFormState,
  );
  const [operationId] = useState(() => crypto.randomUUID());
  const [loads, setLoads] = useState(() =>
    Object.fromEntries(rows.map((row) => [row.key, quantityText(row.loaded)])),
  );
  const errors = state.fieldErrors ?? {};
  const lineError = Object.entries(errors).find(([field]) =>
    field.startsWith('lines'),
  )?.[1];
  const id = delivery?.id ?? 'nouvelle';
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="deliveryId" value={delivery?.id ?? ''} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          rows.map((row) => ({ key: row.key, quantity: loads[row.key] ?? '' })),
        )}
      />
      <FormMessage state={state} />
      <FormField
        id={`jour-${id}`}
        label="Jour"
        name="plannedOn"
        type="date"
        min={today}
        defaultValue={
          delivery?.plannedOn ?? (firstDay > today ? firstDay : today)
        }
        error={errors.plannedOn}
      />
      <ul aria-label="À charger" className="flex flex-col">
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex items-center gap-[10px] border-b border-line py-[8px]"
          >
            <span className="min-w-0 flex-1">
              <b className="block break-words">
                {goodsWords(row.label, row.unit)}
              </b>
              <span
                className={`text-[0.9375rem] ${
                  quantityOf(loads[row.key] ?? '') > row.most
                    ? 'font-semibold text-danger-ink'
                    : 'text-ink-muted'
                }`}
              >
                {quantityText(row.most)} à livrer
              </span>
            </span>
            <input
              aria-label={`Quantité chargée, ${row.label}`}
              inputMode="decimal"
              autoComplete="off"
              value={loads[row.key] ?? ''}
              onChange={(event) => {
                const { value } = event.currentTarget;
                setLoads((all) => ({ ...all, [row.key]: value }));
              }}
              className={`${CONTROL} max-w-[104px] text-right`}
            />
          </li>
        ))}
      </ul>
      {lineError && <p className="font-medium text-danger-ink">{lineError}</p>}
      <FormField
        id={`note-${id}`}
        label="Pour le livreur (facultatif)"
        name="note"
        maxLength={300}
        autoComplete="off"
        defaultValue={delivery?.note}
        placeholder="Avant midi, demander Ibou…"
        error={errors.note}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        {delivery ? 'Enregistrer le chargement' : 'Prévoir la livraison'}
      </SubmitButton>
    </ActionForm>
  );
}

/** « Marquer Livré »: who received it, and a signature if they want. */
export function CompleteForm({
  organizationId,
  deliveryId,
  receiver,
}: {
  organizationId: string;
  deliveryId: string;
  receiver: string;
}) {
  const [state, action, pending] = useActionState(
    completeDelivery,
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
      <input type="hidden" name="deliveryId" value={deliveryId} />
      <FormMessage state={state} />
      <FormField
        label="Reçu par"
        name="receiverName"
        maxLength={80}
        autoComplete="off"
        defaultValue={receiver.slice(0, 80)}
        error={state.fieldErrors?.receiverName}
      />
      <SignatureField name="signature" />
      <SubmitButton pendingLabel="Enregistrement…">
        Marquer « Livré »
      </SubmitButton>
    </ActionForm>
  );
}

/** One button and its answer: cancel, take back, stop. */
export function PlainAction({
  kind,
  organizationId,
  targetId,
  label,
}: {
  kind: 'cancel' | 'stop';
  organizationId: string;
  targetId: string;
  label: string;
}) {
  const [state, action, pending] = useActionState(
    kind === 'cancel' ? cancelDelivery : stopOrder,
    initialFormState,
  );
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input
        type="hidden"
        name={kind === 'cancel' ? 'deliveryId' : 'orderId'}
        value={targetId}
      />
      <FormMessage state={state} />
      <SubmitButton variant="danger" pendingLabel="Enregistrement…">
        {label}
      </SubmitButton>
    </ActionForm>
  );
}
