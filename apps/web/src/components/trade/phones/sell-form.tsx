'use client';

import {
  installmentPlan,
  parseAmount,
  type HandsetDto,
  type TelephonySettingsDto,
} from '@nagaw/shared';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { MoneyInFields } from '@/app/espace/commandes/money-in-fields';
import { sellHandset } from '@/app/espace/telephones/actions';
import { ActionForm } from '@/components/action-form';
import { FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { initialFormState } from '@/lib/auth/form-state';
import { handsetWords, installmentDays } from '@/lib/telephony';
import { tradeMoney } from '../money';
import { Chip, PAGE_ACTION, PageAction, TradeNote } from '../parts';
import { TradeIcon } from '../trade-icon';
import { CustomerField, type PersonOption } from './customer-field';
import { ImeiCard } from './imei-card';
import { PhoneArt } from './phone-art';

/** « Vendre un téléphone » (ADR-091): this one, guaranteed, paid in 1 to n. */
export function SellForm({
  organizationId,
  handset,
  customers,
  settings,
  currency,
  today,
}: {
  organizationId: string;
  handset: HandsetDto;
  customers: PersonOption[];
  settings: TelephonySettingsDto;
  currency: string;
  today: string;
}) {
  const [state, action, pending] = useActionState(
    sellHandset,
    initialFormState,
  );
  const [ids] = useState(() => ({
    sale: crypto.randomUUID(),
    customer: crypto.randomUUID(),
  }));
  const { salePrice } = handset.product;
  const [typed, setTyped] = useState(salePrice > 0 ? String(salePrice) : '');
  const [changing, setChanging] = useState(salePrice === 0);
  const [months, setMonths] = useState(settings.warrantyMonths);
  const [times, setTimes] = useState(1);
  const [customerId, setCustomerId] = useState('');
  const [open, setOpen] = useState(false);
  const errors = state.fieldErrors ?? {};
  const price = parseAmount(typed || '0', currency) ?? 0;
  const plan = installmentPlan(price, times, today);
  const money = (value: number) => tradeMoney(value, currency);
  const guarantees = [...new Set([3, 6, 12, settings.warrantyMonths, 0])].sort(
    (a, b) => (a || 999) - (b || 999),
  );
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <div className="flex items-center gap-[16px]">
        <PhoneArt width={66} />
        <div className="min-w-0">
          <p className="text-[1.25rem] leading-[1.2] font-bold break-words">
            {handset.product.name}
          </p>
          <p className="text-ink-muted">{handsetWords(handset)}</p>
          <p className="metier-title mt-[6px] text-[2rem]">{money(price)}</p>
        </div>
      </div>
      {changing ? (
        <FormField
          label="Prix de vente"
          name="prix-tape"
          inputMode="numeric"
          autoComplete="off"
          value={typed}
          onChange={(event) => setTyped(event.currentTarget.value)}
          error={errors.price}
        />
      ) : (
        <button
          type="button"
          onClick={() => setChanging(true)}
          className="min-h-[44px] self-start font-bold underline"
        >
          Changer le prix
        </button>
      )}
      <ImeiCard imei={handset.imei} />
      <TradeNote tone="success" icon="ok">
        Cet appareil est dans vos téléphones, pas encore vendu.
      </TradeNote>
      {handset.checked !== 12 && (
        <Link href={`/espace/telephones/${handset.id}`}>
          <TradeNote tone="warning" icon="warn">
            {handset.checked === null
              ? 'Il n’a pas été contrôlé. '
              : `Contrôlé, ${handset.checked} points sur 12. `}
            <u>Faire le contrôle</u>
          </TradeNote>
        </Link>
      )}
      <div role="group" aria-labelledby="garantie">
        <p id="garantie" className="mb-[8px] text-[1.0625rem] font-bold">
          Garantie
        </p>
        <div className="flex flex-wrap gap-[8px]">
          {guarantees.map((value) => (
            <Chip
              key={value}
              chosen={months === value}
              className="px-[14px]"
              onClick={() => setMonths(value)}
            >
              {value === 0 ? 'Sans' : `${value} mois`}
            </Chip>
          ))}
        </div>
      </div>
      {settings.maxInstallments > 1 && (
        <div role="group" aria-labelledby="plusieurs-fois">
          <p className="mb-[8px] flex flex-wrap items-baseline justify-between gap-x-3">
            <b id="plusieurs-fois" className="text-[1.0625rem]">
              Payer en plusieurs fois
            </b>
            <span className="text-ink-muted">Total {money(price)}</span>
          </p>
          <div className="flex flex-wrap gap-[8px]">
            {Array.from({ length: settings.maxInstallments }, (_, index) => (
              <Chip
                key={index}
                chosen={times === index + 1}
                className="px-[14px]"
                onClick={() => setTimes(index + 1)}
              >
                {index + 1} fois
              </Chip>
            ))}
          </div>
        </div>
      )}
      <dl className="text-[1rem] leading-[28px]" aria-live="polite">
        {plan.later.length > 0 && (
          <div className="flex justify-between gap-3">
            <dt>{installmentDays(plan.later)}</dt>
            <dd className="shrink-0 tabular-nums">
              {money(plan.later[0]!.amount)} par mois
            </dd>
          </div>
        )}
        <div className="mt-[4px] flex justify-between border-t-2 border-ink pt-[6px] text-[1.3125rem] leading-[34px] font-bold">
          <dt>Aujourd’hui</dt>
          <dd className="tabular-nums">{money(plan.first)}</dd>
        </div>
      </dl>
      {state.status === 'error' && !open && <FormMessage state={state} />}
      <PageAction>
        <button
          type="button"
          aria-haspopup="dialog"
          disabled={price <= 0}
          onClick={() => setOpen(true)}
          className={PAGE_ACTION}
        >
          <TradeIcon name="till" stroke={2.6} />
          Encaisser {money(plan.first)}
        </button>
      </PageAction>
      <BottomSheet open={open} title="Encaisser" onClose={() => setOpen(false)}>
        <ActionForm
          action={action}
          pending={pending}
          noValidate
          className="flex flex-col gap-[14px]"
        >
          <input type="hidden" name="organizationId" value={organizationId} />
          <input type="hidden" name="handsetId" value={handset.id} />
          <input type="hidden" name="clientOperationId" value={ids.sale} />
          <input
            type="hidden"
            name="customerOperationId"
            value={ids.customer}
          />
          <input type="hidden" name="price" value={typed} />
          <input type="hidden" name="warrantyMonths" value={months} />
          <input type="hidden" name="times" value={times} />
          <input type="hidden" name="expectedFirst" value={plan.first} />
          <FormMessage state={state} />
          <CustomerField
            label={times > 1 ? 'Client' : 'Client (facultatif)'}
            customers={customers}
            value={customerId}
            onChange={setCustomerId}
            optional={times === 1}
            errors={errors}
          />
          {times > 1 && (
            <TradeNote tone="neutral" icon="book">
              Il devra {money(price - plan.first)} : c’est noté dans son crédit.
            </TradeNote>
          )}
          <MoneyInFields
            prefix="payment"
            legend={`Il paie ${money(plan.first)}`}
            errors={errors}
          />
          <SubmitButton pendingLabel="Enregistrement…">
            {`Encaisser ${money(plan.first)}`}
          </SubmitButton>
        </ActionForm>
      </BottomSheet>
    </div>
  );
}
