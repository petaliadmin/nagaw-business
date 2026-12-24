'use client';

import {
  DEFAULT_DURATION,
  parseAmount,
  SHADES,
  type CustomerDto,
  type SalonSettingsDto,
  type Shade,
} from '@nagaw/shared';
import { useActionState, useEffect, useRef, useState } from 'react';
import { takeAppointment } from '@/app/espace/commandes/salon-actions';
import { MoneyInFields } from '@/app/espace/commandes/money-in-fields';
import { ActionForm } from '@/components/action-form';
import { CONTROL, FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { FormSteps } from '@/components/ui/form-steps';
import { initialFormState } from '@/lib/auth/form-state';
import { longDay } from '@/lib/salon';
import { tradeMoney } from '../money';
import { TRADE_ACTION, TradeNote } from '../parts';
import { TradeIcon } from '../trade-icon';
import {
  LinesField,
  LinesInput,
  linesProblem,
  linesTotal,
  type SalonLine,
  type SalonOffer,
} from './lines-field';
import { SlotField, type Slot } from './slot-field';

const STEPS = [
  'Pour qui ?',
  'Quelle prestation ?',
  'Avec qui et quand ?',
  'Avance',
];

/** The step a field is on, to come back to it when the server refuses. */
const stepOfField = (field: string): number =>
  /^(customerId|newCustomer)/.test(field)
    ? 0
    : field.startsWith('lines')
      ? 1
      : /^(staffId|due|duration)/.test(field)
        ? 2
        : 3;

/** « Prendre un rendez-vous » (ADR-089): who, what, when, then the money. */
export function TakeAppointment({
  organizationId,
  currency,
  today,
  now,
  customers,
  offers,
  staff,
  settings,
  preset,
}: {
  organizationId: string;
  currency: string;
  today: string;
  now: string;
  customers: Pick<CustomerDto, 'id' | 'name' | 'phone'>[];
  offers: SalonOffer[];
  staff: { id: string; name: string }[];
  settings: Pick<SalonSettingsDto, 'opensAt' | 'closesAt'>;
  /** Coming from a free time, a customer, or a proposed visit. */
  preset: {
    customerId?: string;
    day: string;
    time: string;
    staffId: string;
    lastShade: { shade: Shade; on: string } | null;
  };
}) {
  const [state, action, pending] = useActionState(
    takeAppointment,
    initialFormState,
  );
  const [ids] = useState(() => ({
    order: crypto.randomUUID(),
    customer: crypto.randomUUID(),
  }));
  const [step, setStep] = useState(0);
  const [problem, setProblem] = useState('');
  const [customerId, setCustomerId] = useState(
    preset.customerId ?? (customers.length > 0 ? '' : 'nouveau'),
  );
  const [newName, setNewName] = useState('');
  const [lines, setLines] = useState<SalonLine[]>([]);
  const [slot, setSlot] = useState<Slot>({
    day: preset.day,
    time: preset.time,
    staffId: preset.staffId,
    minutes: DEFAULT_DURATION,
  });
  const [deposit, setDeposit] = useState('');
  const errors = state.fieldErrors ?? {};
  const total = linesTotal(lines, currency);
  const paid = parseAmount(deposit || '0', currency) ?? 0;

  // What the server refuses is shown where it was typed.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    const fields = Object.entries(errors)
      .filter(([, message]) => message)
      .map(([field]) => stepOfField(field));
    if (fields.length > 0) setStep(Math.min(...fields));
  }

  // Focus follows the step, so that a screen reader says where it is.
  const title = useRef<HTMLHeadingElement>(null);
  const focused = useRef(step);
  useEffect(() => {
    if (focused.current === step) return;
    focused.current = step;
    title.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  function next() {
    const missing =
      step === 0
        ? !customerId
          ? 'Choisissez une cliente.'
          : customerId === 'nouveau' && !newName.trim()
            ? 'Tapez le nom de la cliente.'
            : ''
        : step === 1
          ? linesProblem(lines, currency)
          : !slot.day
            ? 'Choisissez le jour.'
            : !slot.time
              ? 'Choisissez l’heure.'
              : '';
    setProblem(missing);
    if (!missing) setStep(step + 1);
  }
  const final = step === STEPS.length - 1;
  const linesError = Object.entries(errors).find(([field]) =>
    field.startsWith('lines'),
  )?.[1];

  return (
    <div className="flex w-full max-w-xl flex-col gap-[14px]">
      <FormSteps step={step + 1} total={STEPS.length} label={STEPS[step]!} />
      <ActionForm
        action={action}
        pending={pending}
        noValidate
        className="flex flex-col gap-[18px] pb-[96px] md:pb-0"
        onKeyDown={(event) => {
          // « Entrée » goes to the next step, it does not send too early.
          if (
            event.key === 'Enter' &&
            !final &&
            event.target instanceof HTMLInputElement
          ) {
            event.preventDefault();
            next();
          }
        }}
      >
        <input type="hidden" name="organizationId" value={organizationId} />
        <input type="hidden" name="clientOperationId" value={ids.order} />
        <input type="hidden" name="customerOperationId" value={ids.customer} />
        <LinesInput lines={lines} currency={currency} />
        <h2
          ref={title}
          tabIndex={-1}
          className="metier-title text-[1.5rem] outline-none"
        >
          {STEPS[step]}
        </h2>
        <FormMessage state={state} />

        <div hidden={step !== 0} className="flex flex-col gap-[14px]">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="customerId" className="font-semibold">
              Cliente
            </label>
            <select
              id="customerId"
              name="customerId"
              value={customerId}
              onChange={(event) => {
                setCustomerId(event.currentTarget.value);
                setProblem('');
              }}
              aria-invalid={errors.customerId ? true : undefined}
              className={CONTROL}
            >
              {customers.length > 0 && (
                <option value="" disabled>
                  Choisissez une cliente
                </option>
              )}
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.phone ? `, ${c.phone}` : ''}
                </option>
              ))}
              <option value="nouveau">Nouvelle cliente…</option>
            </select>
            {errors.customerId && (
              <p className="font-medium text-danger-ink">{errors.customerId}</p>
            )}
          </div>
          {customerId === 'nouveau' && (
            <>
              <FormField
                label="Son nom"
                name="newCustomerName"
                autoComplete="off"
                value={newName}
                onChange={(event) => setNewName(event.currentTarget.value)}
                error={errors.newCustomerName || undefined}
              />
              <FormField
                label="Son téléphone (facultatif)"
                name="newCustomerPhone"
                inputMode="tel"
                autoComplete="off"
                error={errors.newCustomerPhone || undefined}
              />
            </>
          )}
        </div>

        <div hidden={step !== 1} className="flex flex-col gap-[14px]">
          {preset.lastShade && customerId === preset.customerId && (
            <TradeNote tone="neutral" icon="star">
              Dernière teinte : {SHADES[preset.lastShade.shade]}, le{' '}
              {longDay(preset.lastShade.on).toLowerCase()}.
            </TradeNote>
          )}
          {!offers.some((offer) => offer.kind === 'service') && (
            <TradeNote tone="warning" icon="scissors">
              Ajoutez d’abord vos prestations, avec leur prix et leur durée,
              dans « Prestations ».
            </TradeNote>
          )}
          <LinesField
            offers={offers}
            lines={lines}
            currency={currency}
            onChange={(changed) => {
              setLines(changed);
              setProblem('');
              setSlot((before) => ({
                ...before,
                // Two hours of braids and one of care: three hours.
                minutes: Math.min(
                  720,
                  changed.reduce(
                    (sum, line) => sum + (line.service ? line.minutes : 0),
                    0,
                  ) || DEFAULT_DURATION,
                ),
              }));
            }}
          />
          {linesError && (
            <p className="font-medium text-danger-ink">{linesError}</p>
          )}
        </div>

        <div hidden={step !== 2}>
          <SlotField
            value={slot}
            onChange={(changed) => {
              setSlot(changed);
              setProblem('');
            }}
            today={today}
            now={now}
            staff={staff}
            settings={settings}
            errors={errors}
          />
        </div>

        <div hidden={step !== 3} className="flex flex-col gap-[14px]">
          <FormField
            label="Avance (facultatif)"
            name="depositAmount"
            inputMode="numeric"
            autoComplete="off"
            value={deposit}
            onChange={(event) => setDeposit(event.currentTarget.value)}
            error={errors['deposit.amount']}
          />
          {paid > 0 && (
            <MoneyInFields
              prefix="deposit"
              errors={errors}
              legend="Payée par"
            />
          )}
          <FormField
            label="À savoir sur elle (facultatif)"
            name="note"
            placeholder="Cuir chevelu sensible, peu serré…"
            maxLength={500}
            autoComplete="off"
            error={errors.note}
          />
          <dl className="text-[1rem] leading-[28px]">
            <div className="flex justify-between">
              <dt>Prestations</dt>
              <dd className="tabular-nums">{tradeMoney(total, currency)}</dd>
            </div>
            <div className="mt-[4px] flex justify-between border-t-2 border-ink pt-[4px] text-[1.3125rem] leading-[34px] font-bold">
              <dt>Reste à payer</dt>
              <dd className="tabular-nums">
                {tradeMoney(Math.max(total - paid, 0), currency)}
              </dd>
            </div>
          </dl>
        </div>

        <p role="alert" className="font-medium text-danger-ink empty:hidden">
          {problem}
        </p>
        <div className="fixed inset-x-0 bottom-0 z-20 flex gap-[10px] border-t border-line bg-canvas px-[16px] pt-[12px] pb-[calc(16px+env(safe-area-inset-bottom))] md:static md:border-0 md:p-0">
          {step > 0 && (
            <button
              type="button"
              onClick={() => {
                setProblem('');
                setStep(step - 1);
              }}
              aria-label="Étape précédente"
              className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[29px] border-2 border-ink"
            >
              <TradeIcon name="back" stroke={2.6} />
            </button>
          )}
          {final ? (
            <button type="submit" disabled={pending} className={TRADE_ACTION}>
              <TradeIcon name="ok" stroke={2.6} />
              {pending ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          ) : (
            // Its own key: React must not turn it into the submit button
            // under the finger.
            <button
              key="next"
              type="button"
              onClick={next}
              className={TRADE_ACTION}
            >
              Continuer
            </button>
          )}
        </div>
      </ActionForm>
    </div>
  );
}
