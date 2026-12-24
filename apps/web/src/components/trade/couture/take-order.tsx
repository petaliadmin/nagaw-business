'use client';

import {
  FABRIC_COLORS,
  parseAmount,
  type CustomerDto,
  type FabricColor,
  type MeasurementDto,
  type ProductDto,
} from '@nagaw/shared';
import { useActionState, useEffect, useRef, useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { CONTROL, FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { FormSteps } from '@/components/ui/form-steps';
import { takeOutfitOrder } from '@/app/espace/commandes/workshop-actions';
import { MoneyInFields } from '@/app/espace/commandes/money-in-fields';
import { initialFormState } from '@/lib/auth/form-state';
import { tradeMoney } from '../money';
import { Chip, TRADE_ACTION, TradeNote } from '../parts';
import { TradeIcon } from '../trade-icon';
import { FABRIC_HEX, OutfitArt } from './outfit';
import { MeasureFields } from './silhouette';

const STEPS = ['Pour qui ?', 'Ses mesures', 'La tenue', 'Pour quand ?'];
const COLORS = Object.entries(FABRIC_COLORS) as [FabricColor, string][];

/** The step a field is on, to come back to it when the server refuses. */
const stepOfField = (field: string): number =>
  /^(customerId|newCustomer)/.test(field)
    ? 0
    : field.startsWith('measure')
      ? 1
      : field.startsWith('lines')
        ? 2
        : 3;

/**
 * « Prendre une commande » (ADR-087): who, their measurements, the outfit,
 * then the day and the money. One outfit per order: each one has its own
 * step in the workshop.
 */
export function TakeOutfitOrder({
  organizationId,
  currency,
  today,
  customers,
  measured,
  models,
  fabrics,
  customerId: chosenCustomer,
}: {
  organizationId: string;
  currency: string;
  today: string;
  customers: Pick<CustomerDto, 'id' | 'name' | 'phone'>[];
  /** The last measurements of the customers already measured. */
  measured: Record<string, MeasurementDto>;
  /** The services of the shop, proposed as models with their price. */
  models: Pick<ProductDto, 'id' | 'name' | 'salePrice' | 'openPrice'>[];
  /** The fabrics of the workshop, with what is left; null: not counted. */
  fabrics: { id: string; name: string; left: number | null }[];
  /** Coming from the page of a customer. */
  customerId?: string;
}) {
  const [state, action, pending] = useActionState(
    takeOutfitOrder,
    initialFormState,
  );
  const [ids] = useState(() => ({
    order: crypto.randomUUID(),
    customer: crypto.randomUUID(),
  }));
  // Another one each time the figures change: never an old measurement.
  const [measurementId, setMeasurementId] = useState(() => crypto.randomUUID());
  const [measuresChanged, setMeasuresChanged] = useState(false);
  const [step, setStep] = useState(0);
  const [problem, setProblem] = useState('');
  const [customerId, setCustomerId] = useState(
    chosenCustomer ?? (customers.length > 0 ? '' : 'nouveau'),
  );
  const [newName, setNewName] = useState('');
  const [model, setModel] = useState({ productId: '', label: '' });
  const [price, setPrice] = useState('');
  const [color, setColor] = useState<FabricColor>('blue');
  const [from, setFrom] = useState<'customer' | 'shop'>('customer');
  const [fabric, setFabric] = useState('');
  const [fabricName, setFabricName] = useState('');
  const [meters, setMeters] = useState('');
  const [deposit, setDeposit] = useState('');
  const errors = state.fieldErrors ?? {};
  const last = measured[customerId];
  const customer = customers.find((c) => c.id === customerId);
  const roll = fabrics.find((f) => f.id === fabric);
  const needed = Number(meters.replace(',', '.')) || 0;
  const total = parseAmount(price || '0', currency) ?? 0;
  const paid = parseAmount(deposit || '0', currency) ?? 0;

  // What the server refuses is shown where it was typed.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    const fields = Object.entries(state.fieldErrors ?? {})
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
      step === 0 && !customerId
        ? 'Choisissez un client.'
        : step === 0 && customerId === 'nouveau' && !newName.trim()
          ? 'Tapez le nom du client.'
          : step === 2 && !model.label.trim()
            ? 'Dites quelle tenue vous allez coudre.'
            : step === 2 && total <= 0
              ? 'Tapez le prix de la tenue.'
              : step === 2 && from === 'shop' && roll && needed <= 0
                ? 'Dites combien de mètres il faut.'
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
        <input
          type="hidden"
          name="measurementOperationId"
          value={measurementId}
        />
        <input type="hidden" name="measurementId" value={last?.id ?? ''} />
        <input
          type="hidden"
          name="measuresChanged"
          value={measuresChanged ? '1' : ''}
        />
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
              Client
            </label>
            <select
              id="customerId"
              name="customerId"
              value={customerId}
              onChange={(event) => {
                setCustomerId(event.currentTarget.value);
                setMeasuresChanged(false);
                setProblem('');
              }}
              aria-invalid={errors.customerId ? true : undefined}
              className={CONTROL}
            >
              {customers.length > 0 && (
                <option value="" disabled>
                  Choisissez un client
                </option>
              )}
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.phone ? `, ${c.phone}` : ''}
                </option>
              ))}
              <option value="nouveau">Nouveau client…</option>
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
          <TradeNote tone="neutral" icon="tape">
            {last
              ? `Ce sont les dernières mesures de ${customer?.name ?? 'ce client'}. Changez ce qui a bougé.`
              : 'Touchez le corps ou un champ. Vous pouvez aussi mesurer plus tard.'}
          </TradeNote>
          <MeasureFields
            // Another customer, another body.
            key={customerId}
            initial={last?.measures ?? {}}
            errors={errors}
            onChange={() => {
              setMeasuresChanged(true);
              setMeasurementId(crypto.randomUUID());
            }}
          />
          {errors.measures && (
            <p className="font-medium text-danger-ink">{errors.measures}</p>
          )}
        </div>

        <div hidden={step !== 2} className="flex flex-col gap-[14px]">
          {models.length > 0 && (
            <div
              role="group"
              aria-label="Vos modèles"
              className="-mx-[16px] flex gap-[6px] overflow-x-auto px-[16px] py-[4px] [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
            >
              {models.map((item) => (
                <Chip
                  key={item.id}
                  chosen={model.productId === item.id}
                  className="px-[12px]"
                  onClick={() => {
                    setModel({ productId: item.id, label: item.name });
                    if (!item.openPrice && item.salePrice > 0)
                      setPrice(String(item.salePrice));
                    setProblem('');
                  }}
                >
                  {item.name}
                </Chip>
              ))}
            </div>
          )}
          <input type="hidden" name="productId" value={model.productId} />
          <FormField
            label="Tenue"
            name="model"
            placeholder="Grand boubou, robe, ensemble…"
            maxLength={120}
            autoComplete="off"
            value={model.label}
            // Typed by hand: it is no longer the model of the catalogue.
            onChange={(event) =>
              setModel({ productId: '', label: event.currentTarget.value })
            }
            error={linesError}
          />
          <fieldset>
            <legend className="mb-1.5 font-semibold">Couleur du tissu</legend>
            <div className="flex items-center gap-[14px]">
              <OutfitArt color={color} />
              <div className="grid flex-1 grid-cols-5 gap-[8px]">
                {COLORS.map(([value, label]) => (
                  <label
                    key={value}
                    title={label}
                    className={`relative h-[44px] cursor-pointer rounded-[14px] focus-within:outline-3 focus-within:outline-offset-4 focus-within:outline-trade ${
                      color === value
                        ? 'shadow-[0_0_0_3px_white,0_0_0_6px_var(--ink)]'
                        : 'shadow-[inset_0_0_0_1px_var(--line-strong)]'
                    }`}
                    style={{ backgroundColor: FABRIC_HEX[value] }}
                  >
                    <input
                      type="radio"
                      name="fabricColor"
                      value={value}
                      checked={color === value}
                      onChange={() => setColor(value)}
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                    />
                    <span className="sr-only">{label}</span>
                  </label>
                ))}
              </div>
            </div>
            <p aria-live="polite" className="mt-[6px] text-ink-muted">
              {FABRIC_COLORS[color]}
            </p>
          </fieldset>
          <input type="hidden" name="fabricFrom" value={from} />
          <div
            role="group"
            aria-label="Le tissu vient"
            className="flex gap-[6px]"
          >
            <Chip
              chosen={from === 'customer'}
              className="grow basis-0"
              onClick={() => setFrom('customer')}
            >
              Tissu du client
            </Chip>
            <Chip
              chosen={from === 'shop'}
              className="grow basis-0"
              onClick={() => setFrom('shop')}
            >
              De l’atelier
            </Chip>
          </div>
          <input
            type="hidden"
            name="fabricProductId"
            value={from === 'shop' ? fabric : ''}
          />
          {from === 'shop' && fabrics.length > 0 && (
            <div
              role="group"
              aria-label="Tissus de l’atelier"
              className="-mx-[16px] flex gap-[6px] overflow-x-auto px-[16px] py-[4px] [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
            >
              {fabrics.map((item) => (
                <Chip
                  key={item.id}
                  chosen={fabric === item.id}
                  className="px-[12px]"
                  onClick={() => {
                    setFabric(item.id);
                    setFabricName(item.name);
                    setProblem('');
                  }}
                >
                  {item.name}
                  {item.left !== null &&
                    ` ${String(Math.max(item.left, 0)).replace('.', ',')} m`}
                </Chip>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-[10px]">
            <FormField
              label="Tissu (facultatif)"
              name="fabricName"
              value={fabricName}
              onChange={(event) => {
                setFabricName(event.currentTarget.value);
                // Another name: it is no longer the roll of the stock.
                setFabric('');
              }}
              placeholder="Bazin, wax…"
              maxLength={60}
              autoComplete="off"
            />
            <FormField
              label="Mètres (facultatif)"
              name="fabricMeters"
              value={meters}
              onChange={(event) => setMeters(event.currentTarget.value)}
              error={errors['lines.0.fabric.meters']}
              inputMode="decimal"
              maxLength={6}
              autoComplete="off"
            />
          </div>
          {from === 'shop' && roll && roll.left !== null && needed > 0 && (
            <div role="status">
              <TradeNote
                tone={roll.left >= needed ? 'success' : 'warning'}
                icon={roll.left >= needed ? 'ok' : 'warn'}
              >
                {roll.left >= needed
                  ? 'Il y en a assez. Il sort du stock à la coupe.'
                  : `Il manque ${String(Math.round((needed - roll.left) * 100) / 100).replace('.', ',')} m : pensez à en racheter.`}
              </TradeNote>
            </div>
          )}
          <FormField
            label="Prix de la tenue"
            name="price"
            inputMode="numeric"
            autoComplete="off"
            value={price}
            onChange={(event) => setPrice(event.currentTarget.value)}
            error={errors['lines.0.agreedTotal']}
          />
          <FormField
            label="Note (facultatif)"
            name="note"
            placeholder="Broderie au col, manches larges…"
            maxLength={300}
            autoComplete="off"
          />
        </div>

        <div hidden={!final} className="flex flex-col gap-[14px]">
          <FormField
            label="Promise pour le"
            name="dueOn"
            type="date"
            min={today}
            error={errors.dueOn}
          />
          <div className="grid grid-cols-2 gap-[10px]">
            <FormField
              label="Essayage (facultatif)"
              name="fittingOn"
              type="date"
              min={today}
              error={errors['fitting.on']}
            />
            <FormField
              label="À quelle heure"
              name="fittingTime"
              type="time"
              error={errors['fitting.time']}
            />
          </div>
          <FormField
            label="Avance reçue (facultatif)"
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
          <dl className="text-[1rem] leading-[28px]">
            <div className="flex justify-between">
              <dt>Prix de la tenue</dt>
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
