'use client';

import {
  monthName,
  parseAmount,
  shareFees,
  type FamilyDto,
} from '@nagaw/shared';
import { useActionState, useState } from 'react';
import { payFees } from '@/app/espace/classes/actions';
import { MoneyInFields } from '@/app/espace/commandes/money-in-fields';
import { ActionForm } from '@/components/action-form';
import { CONTROL } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { initialFormState } from '@/lib/auth/form-state';
import {
  askedOf,
  halfOf,
  monthsPaid,
  nextPayday,
  pupilInitials,
  sayNames,
  shortDay,
} from '@/lib/school';
import { tradeMoney } from '../money';
import { BigAmount, Chip, PAGE_ACTION, PageAction, TradeNote } from '../parts';
import { TradeIcon } from '../trade-icon';

type Way = 'all' | 'half' | 'other';

/** « Fratrie »: one payment, several children, one receipt (ADR-093). */
export function PayForm({
  organizationId,
  school,
  currency,
  family,
  through,
}: {
  organizationId: string;
  school: string;
  currency: string;
  family: FamilyDto;
  /** A month touched on the year: everything until then. */
  through: string | null;
}) {
  const [state, action, pending] = useActionState(payFees, initialFormState);
  const [operationId] = useState(() => crypto.randomUUID());
  const owing = family.pupils.filter((pupil) =>
    pupil.fees.some((fee) => fee.remaining > 0),
  );
  const [chosen, setChosen] = useState(() =>
    owing.map((pupil) => pupil.enrollmentId),
  );
  const [way, setWay] = useState<Way>('all');
  const [typed, setTyped] = useState('');
  const [restOn, setRestOn] = useState(() =>
    nextPayday(family.today, family.settings),
  );
  const money = (amount: number) => tradeMoney(amount, currency);
  const pupils = owing.filter((pupil) => chosen.includes(pupil.enrollmentId));
  const asked = askedOf(pupils, through);
  const amount =
    way === 'all'
      ? asked.amount
      : way === 'half'
        ? halfOf(asked.amount)
        : (parseAmount(typed, currency) ?? 0);
  const parts = shareFees(amount, pupils);
  // Only what is due waits for a day: a month to come has its own.
  const rest = Math.max(
    0,
    pupils.reduce((sum, pupil) => sum + pupil.due, 0) - amount,
  );
  const paidFor = pupils.filter((pupil) =>
    parts?.some((part) => part.enrollmentId === pupil.enrollmentId),
  );
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex w-full max-w-xl flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="customerId" value={family.customerId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input
        type="hidden"
        name="enrollmentIds"
        value={JSON.stringify(pupils.map((pupil) => pupil.enrollmentId))}
      />
      <input type="hidden" name="amount" value={amount} />
      <input type="hidden" name="restOn" value={rest > 0 ? restOn : ''} />
      <FormMessage state={state} />
      <div aria-live="polite">
        <p className="font-semibold">
          {family.name}
          {asked.month && `, jusqu’à ${monthName(asked.month)}`}
        </p>
        <BigAmount>{money(asked.amount)}</BigAmount>
      </div>
      {owing.length > 1 && (
        <div
          role="group"
          aria-label="Pour quels enfants ?"
          className="flex flex-col gap-[10px]"
        >
          {owing.map((pupil) => {
            const on = chosen.includes(pupil.enrollmentId);
            return (
              <button
                key={pupil.enrollmentId}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setChosen(
                    on
                      ? chosen.filter((id) => id !== pupil.enrollmentId)
                      : [...chosen, pupil.enrollmentId],
                  )
                }
                className={`flex min-h-[72px] items-center gap-[13px] rounded-[20px] px-[14px] py-[7px] text-left ${
                  on ? 'bg-trade-card' : 'bg-surface'
                }`}
              >
                <span
                  aria-hidden
                  className={`flex h-[58px] w-[52px] shrink-0 items-center justify-center text-[1.125rem] font-bold [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)] ${
                    on ? 'bg-trade-link text-white' : 'bg-line text-ink'
                  }`}
                >
                  {pupilInitials(pupil)}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block text-[1.1875rem] break-words">
                    {pupil.firstName}
                  </b>
                  {pupil.class.name}
                </span>
                <b className="shrink-0 text-[1.125rem] tabular-nums">
                  {money(askedOf([pupil], asked.month).amount)}
                </b>
              </button>
            );
          })}
        </div>
      )}
      <div
        role="group"
        aria-label="Combien ?"
        className="flex flex-wrap gap-[8px]"
      >
        {(
          [
            ['all', 'Tout payer'],
            ['half', 'En 2 fois'],
            ['other', 'Autre'],
          ] as const
        ).map(([key, label]) => (
          <Chip
            key={key}
            chosen={way === key}
            onClick={() => setWay(key)}
            className="px-[14px]"
          >
            {label}
          </Chip>
        ))}
      </div>
      {way === 'other' && (
        <label className="flex flex-col gap-1.5">
          <span className="font-semibold">Combien donne la famille ?</span>
          <input
            value={typed}
            onChange={(event) => setTyped(event.currentTarget.value)}
            inputMode="numeric"
            autoComplete="off"
            className={CONTROL}
          />
        </label>
      )}
      {parts === null && (
        <TradeNote tone="danger" icon="warn">
          C’est plus que ce qui reste à payer jusqu’à la fin de l’année.
        </TradeNote>
      )}
      {rest > 0 && amount > 0 && (
        <div className="flex flex-wrap items-end justify-between gap-[10px] border-y border-line py-[10px]">
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">Le reste, quel jour ?</span>
            <input
              type="date"
              min={family.today}
              value={restOn}
              onChange={(event) => setRestOn(event.currentTarget.value)}
              aria-invalid={errors.restOn ? true : undefined}
              className={CONTROL}
            />
          </label>
          <b className="text-[1.0625rem] tabular-nums">{money(rest)}</b>
        </div>
      )}
      <MoneyInFields
        prefix="fee"
        legend="Comment ?"
        errors={{ 'fee.provider': errors['payment.provider'] ?? '' }}
      />
      {parts && parts.length > 0 && (
        <section aria-label="Le reçu" className="flex flex-col gap-[8px]">
          <h2 className="text-[1.0625rem] font-bold">Le reçu</h2>
          <div className="rounded-[18px] border-2 border-ink px-[16px] py-[12px] leading-[1.45]">
            <p className="metier-title text-[1.3125rem]">{school}</p>
            <p>
              Reçu de {family.parent.name}, {money(amount)}
            </p>
            <p>
              {sayNames(paidFor.map((pupil) => pupil.firstName))},{' '}
              {monthsPaid(parts)}
            </p>
            {rest > 0 && (
              <p className="font-bold">
                Reste {money(rest)}
                {restOn && `, le ${shortDay(restOn)}`}
              </p>
            )}
          </div>
          <p className="text-ink-muted">
            Vous pourrez l’envoyer sur WhatsApp juste après.
          </p>
        </section>
      )}
      <PageAction>
        <button
          type="submit"
          disabled={pending || !parts || parts.length === 0}
          className={PAGE_ACTION}
        >
          <TradeIcon name="ok" stroke={2.8} />
          {pending
            ? 'Enregistrement…'
            : pupils.length === 0
              ? 'Choisir un enfant'
              : `Recevoir ${money(amount)}`}
        </button>
      </PageAction>
    </ActionForm>
  );
}
