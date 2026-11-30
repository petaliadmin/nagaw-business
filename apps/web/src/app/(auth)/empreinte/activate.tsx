'use client';

import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
} from '@simplewebauthn/browser';
import { Check, Fingerprint } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { PinPad } from '@/components/pin-pad';
import {
  passkeyRegistrationOptions,
  registerPasskey,
  skipPasskey,
} from '../passkey-actions';

/** What the person sees in her list of phones. */
function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'Téléphone Android';
  return 'Ordinateur';
}

/**
 * Turning the fingerprint on (ADR-076): the code is typed again, then the
 * phone asks for the finger. The phone's request is started by the last
 * key pressed, as browsers want it started by a touch.
 */
export function ActivatePasskey({
  next,
  offered,
}: {
  next: string | null;
  /** Shown right after a sign-in: a phone without sensor goes on. */
  offered: boolean;
}) {
  const [step, setStep] = useState<'intro' | 'code'>('intro');
  const [options, setOptions] = useState<{
    challengeId: string;
    options: Record<string, unknown>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The phone refused or could not make the key: the code is offered.
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  // No sensor on this phone: the offer is not made here again.
  useEffect(() => {
    if (!offered) return;
    let cancelled = false;
    void (async () => {
      const able =
        browserSupportsWebAuthn() && (await platformAuthenticatorIsAvailable());
      if (!able && !cancelled) await skipPasskey(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [offered, next]);

  const begin = () =>
    start(async () => {
      setError(null);
      if (
        !browserSupportsWebAuthn() ||
        !(await platformAuthenticatorIsAvailable())
      ) {
        setError(
          'Ce téléphone n’a pas de capteur d’empreinte utilisable : continuez avec votre code secret.',
        );
        return;
      }
      const step = await passkeyRegistrationOptions();
      if (!step.ok) {
        setError(step.message);
        return;
      }
      setOptions(step);
      setStep('code');
    });

  const finish = (pin: string) =>
    start(async () => {
      if (!options) return;
      setError(null);
      let response;
      try {
        response = await startRegistration({
          optionsJSON:
            options.options as unknown as PublicKeyCredentialCreationOptionsJSON,
        });
      } catch (failure) {
        console.warn('Empreinte non enregistrée par le téléphone', failure);
        const name = failure instanceof Error ? failure.name : '';
        setError(
          name === 'InvalidStateError'
            ? 'Ce téléphone a déjà une empreinte pour Nagaw. Continuez avec votre code secret.'
            : 'L’empreinte n’a pas marché. Réessayez, ou continuez avec votre code secret.',
        );
        setFailed(true);
        return;
      }
      const result = await registerPasskey(
        {
          challengeId: options.challengeId,
          response,
          pin,
          deviceLabel: deviceLabel(),
        },
        next,
      );
      if (!result || result.ok) return;
      setError(result.message);
      // A spent challenge: a new one for the next try.
      if (result.code !== 'INVALID_CREDENTIALS') {
        setOptions(null);
        setStep('intro');
      }
    });

  if (step === 'code')
    return (
      <div className="flex flex-1 flex-col">
        <div className="flex flex-col items-center gap-1.5 text-center">
          <h1 className="text-[1.625rem] leading-tight font-black">
            Confirmez avec votre code
          </h1>
          <p className="text-ink-muted">
            Ensuite, le téléphone demandera votre empreinte.
          </p>
        </div>
        <div className="mt-4 flex flex-1 flex-col">
          <PinPad
            compact
            hideLabel
            label="Code secret (4 chiffres)"
            error={error ?? undefined}
            onComplete={finish}
            below={
              pending ? (
                <p role="status" className="font-bold text-ink-muted">
                  Enregistrement…
                </p>
              ) : failed ? (
                // The fingerprint failed: the code, already typed at the
                // sign-in, is enough to go on (ADR-076).
                <form action={skipPasskey.bind(null, next)} className="w-full">
                  <button
                    type="submit"
                    className="flex min-h-[3.25rem] w-full items-center justify-center rounded-full bg-ink px-4 text-base font-extrabold text-canvas"
                  >
                    Continuer avec mon code secret
                  </button>
                </form>
              ) : undefined
            }
          />
        </div>
      </div>
    );

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <span
          aria-hidden
          className="flex size-24 items-center justify-center rounded-full bg-brand-soft text-brand-ink"
        >
          <Fingerprint className="size-12" strokeWidth={1.8} />
        </span>
        <h1 className="text-[1.625rem] leading-tight font-black">
          Plus rapide la prochaine fois ?
        </h1>
        <p className="text-ink-muted">
          Ouvrez Nagaw avec votre empreinte, sans taper votre code. Il marche
          toujours si besoin.
        </p>
        <ul className="flex w-full flex-col gap-2 rounded-[1.25rem] bg-surface px-4 py-3.5 text-left">
          <li className="flex gap-2.5">
            <Check
              aria-hidden
              className="mt-0.5 size-5 shrink-0 text-sales-ink"
              strokeWidth={2.6}
            />
            Votre empreinte reste dans votre téléphone : Nagaw ne la voit
            jamais.
          </li>
          <li className="flex gap-2.5">
            <Check
              aria-hidden
              className="mt-0.5 size-5 shrink-0 text-sales-ink"
              strokeWidth={2.6}
            />
            Seulement sur ce téléphone. À retirer quand vous voulez.
          </li>
        </ul>
        {error && (
          <p
            role="alert"
            className="rounded-2xl bg-danger-soft px-3 py-2 font-bold text-danger-ink"
          >
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={begin}
          disabled={pending}
          className="flex min-h-[3.625rem] items-center justify-center gap-2.5 rounded-full bg-ink text-lg font-black text-canvas disabled:opacity-60"
        >
          <Fingerprint aria-hidden className="size-6" strokeWidth={2} />
          {pending ? 'Un instant…' : 'Activer l’empreinte'}
        </button>
        <form action={skipPasskey.bind(null, next)}>
          <button
            type="submit"
            className="flex min-h-12 w-full items-center justify-center font-extrabold"
          >
            Plus tard
          </button>
        </form>
      </div>
    </div>
  );
}
