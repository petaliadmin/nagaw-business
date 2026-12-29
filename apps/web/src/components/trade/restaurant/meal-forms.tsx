'use client';

import { billShares, type OrderDto, type TicketStep } from '@nagaw/shared';
import { useActionState, useState } from 'react';
import {
  changeMeal,
  leaveForDelivery,
  payShare,
  removeTicketLine,
  setTicketStep,
} from '@/app/espace/salle/actions';
import { MoneyInFields } from '@/app/espace/commandes/money-in-fields';
import { ActionForm } from '@/components/action-form';
import { FormField, SelectField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { initialFormState } from '@/lib/auth/form-state';
import type { FormState } from '@/lib/auth/form-state';
import { tradeMoney } from '../money';
import { PAGE_ACTION, PageAction } from '../parts';
import { TradeIcon, type TradeIconName } from '../trade-icon';

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** One touch, one change: « Prêt », « Servi », « L’addition ». */
export function OneTouch({
  action: run,
  organizationId,
  fields,
  className,
  children,
  label,
}: {
  action: Action;
  organizationId: string;
  fields: Record<string, string>;
  className: string;
  children: React.ReactNode;
  /** When the words shown are not enough. */
  label?: string;
}) {
  const [state, action, pending] = useActionState(run, initialFormState);
  return (
    <ActionForm action={action} pending={pending} className="contents">
      <input type="hidden" name="organizationId" value={organizationId} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button
        type="submit"
        disabled={pending}
        aria-label={label}
        className={className}
      >
        {children}
      </button>
      {state.status === 'error' && <FormMessage state={state} />}
    </ActionForm>
  );
}

/** The same, on the gold button of the page. */
export function GoldTouch({
  icon,
  label,
  ...props
}: Omit<Parameters<typeof OneTouch>[0], 'className' | 'children' | 'label'> & {
  icon: TradeIconName;
  label: string;
}) {
  return (
    <PageAction>
      <OneTouch {...props} className={PAGE_ACTION}>
        <TradeIcon name={icon} stroke={2.6} />
        {label}
      </OneTouch>
    </PageAction>
  );
}

const SMALL =
  'flex h-[44px] shrink-0 items-center justify-center rounded-[22px] border-2 border-ink bg-canvas px-[15px] text-[1rem] font-bold disabled:opacity-60';

/** Where a ticket goes next. */
export function TicketButton({
  organizationId,
  ticketId,
  step,
  children,
  label,
}: {
  organizationId: string;
  ticketId: string;
  step: TicketStep;
  children: string;
  label: string;
}) {
  return (
    <OneTouch
      action={setTicketStep}
      organizationId={organizationId}
      fields={{ ticketId, step }}
      className={SMALL}
      label={label}
    >
      {children}
    </OneTouch>
  );
}

export function RemoveLine({
  organizationId,
  ticketId,
  line,
  dish,
}: {
  organizationId: string;
  ticketId: string;
  line: number;
  dish: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(
    removeTicketLine,
    initialFormState,
  );
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Retirer ${dish}`}
        onClick={() => setOpen(true)}
        className="flex size-[44px] shrink-0 items-center justify-center text-ink-muted"
      >
        <TradeIcon name="cross" size={20} stroke={2.8} />
      </button>
      <BottomSheet
        open={open}
        title="Retirer ce plat ?"
        onClose={() => setOpen(false)}
      >
        <ActionForm
          action={action}
          pending={pending}
          className="flex flex-col gap-[14px]"
        >
          <input type="hidden" name="organizationId" value={organizationId} />
          <input type="hidden" name="ticketId" value={ticketId} />
          <input type="hidden" name="line" value={line} />
          <FormMessage state={state} />
          <p>
            {dish} ne sera plus sur l’addition, et la cuisine le verra barré.
          </p>
          <SubmitButton variant="danger" pendingLabel="Retrait…">
            Retirer le plat
          </SubmitButton>
        </ActionForm>
      </BottomSheet>
    </>
  );
}

/** « Addition partagée »: each one gives a round part, one after the other. */
export function SplitBill({
  organizationId,
  order,
  currency,
}: {
  organizationId: string;
  order: OrderDto;
  currency: string;
}) {
  const paid = order.payments.filter((p) => p.kind === 'deposit').length;
  const [state, action, pending] = useActionState(payShare, initialFormState);
  const [people, setPeople] = useState(() =>
    Math.max(2, (order.meal?.guests ?? 2) - paid),
  );
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [seen, setSeen] = useState(paid);
  // One has paid: one less to pay, and the next part is another payment.
  if (seen !== paid) {
    setSeen(paid);
    setPeople(Math.max(1, people - (paid - seen)));
    setOperationId(crypto.randomUUID());
  }
  const shares = billShares(order.remaining, people);
  const money = (value: number) => tradeMoney(value, currency);
  const STEP =
    'flex h-[52px] w-[46px] items-center justify-center [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)] disabled:opacity-40';
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="orderId" value={order.id} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input type="hidden" name="amount" value={shares[0] ?? 0} />
      <FormMessage state={state} />
      <div className="flex items-center justify-between gap-[10px]">
        <span className="font-bold">
          {paid > 0 ? 'Encore à payer' : 'Ils sont'}
        </span>
        <span className="flex items-center gap-[6px]">
          <button
            type="button"
            aria-label="Moins de personnes"
            disabled={people <= 1}
            onClick={() => setPeople(people - 1)}
            className={`${STEP} bg-ink text-canvas`}
          >
            <TradeIcon name="minus" size={22} stroke={3} />
          </button>
          <output className="min-w-[52px] text-center text-[1.3125rem] font-bold tabular-nums">
            {people}
          </output>
          <button
            type="button"
            aria-label="Plus de personnes"
            disabled={people >= 50}
            onClick={() => setPeople(people + 1)}
            className={`${STEP} bg-gold text-night`}
          >
            <TradeIcon name="plus" size={22} stroke={3} />
          </button>
        </span>
      </div>
      <p aria-live="polite">
        <b className="metier-title text-[2.25rem]">{money(shares[0] ?? 0)}</b>{' '}
        chacun
        {shares.length > 1 && shares.at(-1) !== shares[0] && (
          <span className="text-ink-muted">
            , {money(shares.at(-1)!)} pour le dernier
          </span>
        )}
      </p>
      {shares.length > 1 ? (
        <>
          <MoneyInFields
            prefix="share"
            legend="Le premier paie"
            errors={{ 'share.provider': state.fieldErrors?.provider ?? '' }}
          />
          <SubmitButton variant="sell" pendingLabel="Enregistrement…">
            {`Encaisser une part, ${money(shares[0]!)}`}
          </SubmitButton>
        </>
      ) : (
        <p className="font-bold">
          C’est la dernière part : touchez « Encaisser » en bas, la table se
          libère.
        </p>
      )}
    </ActionForm>
  );
}

/** Another table, or one more person. */
export function MoveMealForm({
  organizationId,
  order,
  tables,
}: {
  organizationId: string;
  order: OrderDto;
  /** The free ones. */
  tables: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(changeMeal, initialFormState);
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="orderId" value={order.id} />
      <FormMessage state={state} />
      <SelectField
        id={`table-${order.id}`}
        label="Table"
        name="tableId"
        defaultValue=""
        options={[
          { value: '', label: `Rester (${order.meal!.name})` },
          ...tables.map((table) => ({ value: table.id, label: table.name })),
        ]}
        error={state.fieldErrors?.tableId}
      />
      <FormField
        id={`personnes-${order.id}`}
        label="Combien sont-ils ?"
        name="guests"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={order.meal!.guests ?? ''}
        error={state.fieldErrors?.guests}
      />
      <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
    </ActionForm>
  );
}

export function LeaveButton({
  organizationId,
  orderId,
}: {
  organizationId: string;
  orderId: string;
}) {
  return (
    <GoldTouch
      action={leaveForDelivery}
      organizationId={organizationId}
      fields={{ orderId }}
      icon="truck"
      label="Le livreur part"
    />
  );
}
