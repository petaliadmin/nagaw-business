'use client';

import {
  REPAIR_ACCESSORIES,
  REPAIR_FAULT_KEYS,
  REPAIR_FAULTS,
  type OrderDto,
  type RepairAccessory,
  type RepairDto,
  type TelephonySettingsDto,
} from '@nagaw/shared';
import { useActionState, useId, useState } from 'react';
import { MoneyInFields } from '@/app/espace/commandes/money-in-fields';
import {
  changeRepair,
  changeRepairLines,
  repairAnswer,
  saveTelephonySettings,
  takeRepair,
} from '@/app/espace/telephones/actions';
import { ActionForm } from '@/components/action-form';
import { FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { initialFormState } from '@/lib/auth/form-state';
import { repairLinesOf, type RepairLine } from '@/lib/telephony';
import { PAGE_ACTION, PageAction, TradeNote } from '../parts';
import { TradeIcon } from '../trade-icon';
import { CustomerField, type PersonOption } from './customer-field';
import { DiagnosisField, type RepairPart } from './diagnosis';
import { ImeiField } from './imei-field';

const ACCESSORIES = Object.entries(REPAIR_ACCESSORIES) as [
  RepairAccessory,
  string,
][];
const PILL =
  'flex min-h-[44px] cursor-pointer items-center rounded-[22px] border-2 border-ink px-[14px] font-bold focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus has-checked:bg-ink has-checked:text-canvas';

/** The phone left at the counter: what it is, what is with it. */
function DeviceFields({
  repair,
  imei: initialImei = '',
  device = '',
  errors,
}: {
  repair?: RepairDto;
  imei?: string;
  device?: string;
  errors: Record<string, string>;
}) {
  // The page left behind stays in the document: no id is shared.
  const id = useId();
  const [imei, setImei] = useState(repair?.imei ?? initialImei);
  const at = (name: string) => errors[`repair.${name}`] ?? errors[name];
  return (
    <>
      <FormField
        label="Quel téléphone ?"
        id={`${id}-appareil`}
        name="device"
        maxLength={80}
        autoComplete="off"
        placeholder="Marque, modèle, couleur"
        defaultValue={repair?.device ?? device}
        error={at('device')}
      />
      <ImeiField
        label="IMEI (facultatif)"
        value={imei}
        onChange={setImei}
        error={at('imei')}
      />
      <FormField
        label="Qu’est-ce qui ne va pas ? (facultatif)"
        id={`${id}-panne`}
        name="problem"
        maxLength={300}
        autoComplete="off"
        placeholder="Écran cassé, le tactile répond"
        defaultValue={repair?.problem}
        error={at('problem')}
      />
      <TradeNote tone="neutral" icon="shield">
        Ne notez jamais le code du téléphone ici.
      </TradeNote>
      <fieldset>
        <legend className="mb-[8px] font-semibold">Laissé avec</legend>
        <div className="flex flex-wrap gap-[8px]">
          {ACCESSORIES.map(([value, label]) => (
            <label key={value} className={PILL}>
              <input
                type="checkbox"
                name="accessories"
                value={value}
                defaultChecked={repair?.accessories.includes(value)}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-[8px] font-semibold">
          A-t-il sauvegardé ses photos et ses contacts ?
        </legend>
        <div className="flex flex-wrap gap-[8px]">
          {(
            [
              ['oui', 'Oui', true],
              ['non', 'Non', false],
              ['', 'Pas demandé', null],
            ] as const
          ).map(([value, label, saved]) => (
            <label key={label} className={PILL}>
              <input
                type="radio"
                name="backup"
                value={value}
                defaultChecked={(repair?.backup ?? null) === saved}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <FormField
        label="Qui répare ? (facultatif)"
        id={`${id}-reparateur`}
        name="technician"
        maxLength={60}
        autoComplete="off"
        defaultValue={repair?.technician}
        error={at('technician')}
      />
    </>
  );
}

const Title = ({ children }: { children: string }) => (
  <h2 className="metier-title text-[1.3125rem]">{children}</h2>
);

/** « Déposer un téléphone » (ADR-091): who, what, what is broken, when. */
export function TakeRepair({
  organizationId,
  currency,
  today,
  customers,
  customerId: chosen = '',
  imei,
  device,
  settings,
  parts,
}: {
  organizationId: string;
  currency: string;
  today: string;
  customers: PersonOption[];
  customerId?: string;
  /** Of a phone the shop sold, coming from its passport. */
  imei?: string;
  device?: string;
  settings: TelephonySettingsDto;
  parts: RepairPart[];
}) {
  const [state, action, pending] = useActionState(takeRepair, initialFormState);
  const [ids] = useState(() => ({
    order: crypto.randomUUID(),
    customer: crypto.randomUUID(),
  }));
  const [customerId, setCustomerId] = useState(chosen);
  const [lines, setLines] = useState<RepairLine[]>([]);
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex w-full max-w-3xl flex-col gap-[18px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="clientOperationId" value={ids.order} />
      <input type="hidden" name="customerOperationId" value={ids.customer} />
      <FormMessage state={state} />
      <CustomerField
        label="Client"
        customers={customers}
        value={customerId}
        onChange={setCustomerId}
        errors={errors}
      />
      <DeviceFields imei={imei} device={device} errors={errors} />
      <Title>Ce qui est cassé</Title>
      <DiagnosisField
        lines={lines}
        onChange={setLines}
        settings={settings}
        parts={parts}
        currency={currency}
        errors={errors}
      />
      <Title>Pour quand ?</Title>
      <div className="grid grid-cols-2 gap-3">
        <FormField
          label="Jour"
          name="dueOn"
          type="date"
          min={today}
          defaultValue={today}
          error={errors.dueOn}
        />
        <FormField
          label="Heure (facultatif)"
          name="dueTime"
          type="time"
          error={errors.dueTime}
        />
      </div>
      {lines.length > 0 && (
        <>
          <FormField
            label="Acompte reçu (facultatif)"
            name="depositAmount"
            inputMode="numeric"
            autoComplete="off"
            error={errors['deposit.amount']}
          />
          <MoneyInFields prefix="deposit" legend="Payé avec" errors={errors} />
        </>
      )}
      <PageAction>
        <button type="submit" disabled={pending} className={PAGE_ACTION}>
          <TradeIcon name="wrench" stroke={2.6} />
          {pending ? 'Enregistrement…' : 'Déposer le téléphone'}
        </button>
      </PageAction>
    </ActionForm>
  );
}

function OrderFields({
  organizationId,
  orderId,
}: {
  organizationId: string;
  orderId: string;
}) {
  return (
    <>
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="orderId" value={orderId} />
    </>
  );
}

/** The price, after the diagnosis or when it changes. */
export function RepairLinesForm({
  organizationId,
  order,
  settings,
  parts,
  currency,
}: {
  organizationId: string;
  order: OrderDto;
  settings: TelephonySettingsDto;
  parts: RepairPart[];
  currency: string;
}) {
  const [state, action, pending] = useActionState(
    changeRepairLines,
    initialFormState,
  );
  const [lines, setLines] = useState(() => repairLinesOf(order.lines));
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <OrderFields organizationId={organizationId} orderId={order.id} />
      <DiagnosisField
        lines={lines}
        onChange={setLines}
        settings={settings}
        parts={parts}
        currency={currency}
        errors={state.fieldErrors}
      />
      <FormMessage state={state} />
      {lines.length > 0 && (
        <SubmitButton pendingLabel="Enregistrement…">
          Enregistrer le prix
        </SubmitButton>
      )}
    </ActionForm>
  );
}

export function RepairSheetForm({
  organizationId,
  order,
}: {
  organizationId: string;
  order: OrderDto;
}) {
  const [state, action, pending] = useActionState(
    changeRepair,
    initialFormState,
  );
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <OrderFields organizationId={organizationId} orderId={order.id} />
      <DeviceFields repair={order.repair!} errors={state.fieldErrors ?? {}} />
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer la fiche
      </SubmitButton>
    </ActionForm>
  );
}

/** « Il est d’accord », « Sous garantie », « Rendre payante ». */
export function RepairAnswer({
  organizationId,
  order,
  kind,
  label,
}: {
  organizationId: string;
  order: OrderDto;
  kind: 'accept' | 'free' | 'paid';
  label: string;
}) {
  const [state, action, pending] = useActionState(
    repairAnswer,
    initialFormState,
  );
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-col gap-3"
    >
      <OrderFields organizationId={organizationId} orderId={order.id} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="total" value={order.total} />
      {state.status === 'error' && <FormMessage state={state} />}
      <SubmitButton pendingLabel="Un instant…" variant="secondary">
        {label}
      </SubmitButton>
    </ActionForm>
  );
}

/** « Vos tarifs »: nothing is proposed, every shop has its prices. */
export function TelephonySettingsForm({
  organizationId,
  settings,
}: {
  organizationId: string;
  settings: TelephonySettingsDto;
}) {
  const [state, action, pending] = useActionState(
    saveTelephonySettings,
    initialFormState,
  );
  const errors = state.fieldErrors ?? {};
  const money = (value: number | null | undefined) =>
    value === null || value === undefined ? '' : String(value);
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex max-w-xl flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <FormMessage state={state} />
      {REPAIR_FAULT_KEYS.map((key) => (
        <FormField
          key={key}
          label={`${REPAIR_FAULTS[key]} : prix habituel`}
          name={`price-${key}`}
          inputMode="numeric"
          autoComplete="off"
          defaultValue={money(settings.faultPrices[key])}
          error={errors[`faultPrices.${key}`]}
        />
      ))}
      <FormField
        label="Main d’œuvre"
        name="labour"
        inputMode="numeric"
        autoComplete="off"
        hint="Ajoutée une fois à chaque réparation. Laissez vide si elle est dans vos prix."
        defaultValue={money(settings.labour)}
        error={errors.labour}
      />
      <FormField
        label="Garantie proposée à la vente, en mois"
        name="warrantyMonths"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={settings.warrantyMonths}
        error={errors.warrantyMonths}
      />
      <FormField
        label="Payer un téléphone en combien de fois, au plus ?"
        name="maxInstallments"
        inputMode="numeric"
        autoComplete="off"
        hint="1 : toujours tout de suite."
        defaultValue={settings.maxInstallments}
        error={errors.maxInstallments}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer les tarifs
      </SubmitButton>
    </ActionForm>
  );
}
