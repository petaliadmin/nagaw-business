'use client';

import { DEFAULT_ACCOUNT_COUNTRY, maskAccountPhone } from '@nagaw/shared';
import { ArrowRight, Lock } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useActionState, useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { NextField } from '@/components/next-field';
import { PhoneField } from '@/components/phone-field';
import { PinPad } from '@/components/pin-pad';
import { initialFormState } from '@/lib/auth/form-state';
import { changePhone, signIn } from '../actions';
import { PasskeyButton, PasskeyKey } from './passkey-button';

const LINK =
  'inline-flex min-h-11 items-center font-extrabold text-brand-ink underline-offset-4 hover:underline';

/** The error of the last try, shown under the dots (ADR-076). */
function pinError(state: { status: string; message?: string; code?: string }) {
  return state.status === 'error' && state.code !== 'PHONE_LOCKED'
    ? state.message
    : undefined;
}

/** Too many wrong codes (ADR-058): the number waits, the team can help. */
function Locked({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2 rounded-3xl bg-warning-soft p-4 text-warning-ink"
    >
      <p className="text-lg font-black">Trop d’essais</p>
      <p className="font-semibold">{message}</p>
    </div>
  );
}

/**
 * A new device (ADR-076): the number first, alone, then the code on the
 * pad. Nothing is asked of the API between the two: whether a number has
 * an account is never told (ADR-058).
 */
export function SignInForm({ passkeys }: { passkeys: boolean }) {
  const [state, action, pending] = useActionState(signIn, initialFormState);
  const [step, setStep] = useState<'number' | 'code'>('number');
  const [phone, setPhone] = useState<{ value: string; valid: boolean }>({
    value: '',
    valid: false,
  });
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  // A number refused by the server brings its step back.
  const shown =
    state.status === 'error' && state.fieldErrors?.number ? 'number' : step;
  const locked = state.code === 'PHONE_LOCKED' ? state.message : undefined;

  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-1 flex-col"
      noValidate
    >
      <Suspense fallback={null}>
        <NextField />
      </Suspense>

      <div className={shown === 'number' ? 'flex flex-1 flex-col' : 'hidden'}>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-extrabold text-brand-ink">Étape 1 sur 2</p>
          <h1 className="text-[1.875rem] leading-tight font-black">
            Votre numéro
          </h1>
          <p className="text-ink-muted">
            Celui de votre compte Nagaw. Ensuite, votre code secret.
          </p>
        </div>
        <div className="mt-6 flex flex-col gap-2">
          <PhoneField
            errors={shown === 'number' ? state.fieldErrors : undefined}
            onPhoneChange={(value, valid) => setPhone({ value, valid })}
          />
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Lock aria-hidden className="size-4" />
            Pas de SMS : votre code secret suffit.
          </p>
        </div>
        {passkeyError && (
          <p
            role="alert"
            className="mt-4 rounded-2xl bg-danger-soft px-3 py-2 font-bold text-danger-ink"
          >
            {passkeyError}
          </p>
        )}
        <div className="min-h-6 flex-1" />
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            disabled={!phone.valid}
            onClick={() => setStep('code')}
            className="flex min-h-[3.75rem] items-center justify-center gap-2 rounded-full bg-ink text-lg font-black text-canvas disabled:bg-line disabled:text-ink-muted"
          >
            Continuer
            <ArrowRight aria-hidden className="size-5" strokeWidth={2.4} />
          </button>
          {passkeys && <PasskeyButton onError={setPasskeyError} />}
          <CreateShopCard />
        </div>
      </div>

      {shown === 'code' && (
        <div className="flex flex-1 flex-col">
          <button
            type="button"
            onClick={() => setStep('number')}
            className="-ml-2 inline-flex min-h-11 items-center self-start px-2 font-extrabold"
          >
            ‹ Retour
          </button>
          <div className="mt-1 flex flex-col gap-1.5">
            <p className="text-sm font-extrabold text-brand-ink">
              Étape 2 sur 2
            </p>
            <h1 className="text-[1.75rem] leading-tight font-black">
              Votre code secret
            </h1>
            <p className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-surface px-3 py-1.5 font-extrabold tabular-nums">
                {maskAccountPhone(phone.value.replace(/\D/g, ''))}
              </span>
              <button
                type="button"
                onClick={() => setStep('number')}
                className={LINK}
              >
                Changer
              </button>
            </p>
          </div>
          <div className="mt-4 flex flex-1 flex-col">
            {locked ? (
              <Locked message={locked} />
            ) : (
              <PinPad
                compact
                hideLabel
                error={pinError(state)}
                below={
                  <Link href="/code-oublie" className={LINK}>
                    Code secret oublié ?
                  </Link>
                }
              />
            )}
          </div>
        </div>
      )}
    </ActionForm>
  );
}

/** « Créer ma boutique », with what it gives (ADR-054, ADR-067). */
function CreateShopCard() {
  return (
    <Link
      href="/inscription"
      className="flex items-center gap-3 rounded-[1.25rem] border-2 border-line bg-canvas px-3.5 py-3"
    >
      <span
        aria-hidden
        className="flex size-11 shrink-0 items-center justify-center rounded-[0.875rem] bg-sales-soft text-sales-ink"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 9l1.5-5h15L21 9" />
          <path d="M4 9v11h16V9" />
          <path d="M9 20v-6h6v6" />
          <path d="M19 1v4M17 3h4" />
        </svg>
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="text-sm font-bold text-ink-muted">
          Nouveau sur Nagaw ?
        </span>
        <span className="text-[1.0625rem] font-black">Créer ma boutique</span>
        <span className="text-sm font-bold text-sales-ink">
          Gratuit pour commencer · prête en 3 étapes
        </span>
      </span>
      <ArrowRight aria-hidden className="size-5 shrink-0" strokeWidth={2.4} />
    </Link>
  );
}

/**
 * The number already signed in on this device (ADR-059): only the code,
 * on the pad; the fingerprint left of the 0 when this phone has a key
 * (ADR-076). The number is half hidden: the phone may be shared.
 */
export function KnownPhoneSignInForm({
  phone,
  passkeyId,
}: {
  phone: string;
  /** The key made on this phone (ADR-076): the sensor opens at once. */
  passkeyId: string | null;
}) {
  const [state, action, pending] = useActionState(signIn, initialFormState);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const locked = state.code === 'PHONE_LOCKED' ? state.message : undefined;
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <span
          aria-hidden
          className="flex size-11 items-center justify-center rounded-full bg-brand-soft text-brand-ink [@media(max-height:680px)]:hidden"
        >
          <Lock className="size-6" strokeWidth={2.2} />
        </span>
        <h1 className="text-[1.625rem] leading-tight font-black">Bon retour</h1>
        <p className="text-ink-muted">
          Tapez votre code secret pour{' '}
          <span className="font-extrabold whitespace-nowrap text-ink tabular-nums">
            {maskAccountPhone(phone)}
          </span>
        </p>
      </div>
      <ActionForm
        action={action}
        pending={pending}
        className="mt-3 flex flex-1 flex-col"
        noValidate
      >
        <Suspense fallback={null}>
          <NextField />
        </Suspense>
        {/* With `+`, the number keeps its own code whatever the country. */}
        <input type="hidden" name="country" value={DEFAULT_ACCOUNT_COUNTRY} />
        <input type="hidden" name="number" value={`+${phone}`} />
        {locked ? (
          <Locked message={locked} />
        ) : (
          <PinPad
            compact
            hideLabel
            error={passkeyError ?? pinError(state)}
            leftKey={
              passkeyId ? (
                <PasskeyKey
                  credentialId={passkeyId}
                  onError={setPasskeyError}
                />
              ) : undefined
            }
          />
        )}
      </ActionForm>
      <div className="mt-1 flex items-center justify-between">
        <Link href="/code-oublie" className={LINK}>
          Code oublié ?
        </Link>
        <form action={changePhone}>
          <Suspense fallback={null}>
            <NextField />
          </Suspense>
          <button
            type="submit"
            className="inline-flex min-h-11 items-center font-extrabold"
          >
            Autre numéro
          </button>
        </form>
      </div>
    </div>
  );
}
