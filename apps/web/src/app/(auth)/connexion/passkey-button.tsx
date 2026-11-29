'use client';

import {
  browserSupportsWebAuthn,
  startAuthentication,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { Fingerprint } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useSyncExternalStore, useTransition } from 'react';
import { passkeySignIn, passkeySignInOptions } from '../passkey-actions';

const noChange = () => () => {};

const REFUSED =
  'Empreinte non reconnue. Réessayez, ou tapez votre code secret.';

/**
 * Signs in with the fingerprint (ADR-076): the phone shows its own
 * request, the API checks the answer and opens the session.
 */
function usePasskeySignIn(onError: (message: string | null) => void) {
  const next = useSearchParams().get('next');
  const [pending, start] = useTransition();
  // Known only in the browser: the server renders without the button.
  const supported = useSyncExternalStore(
    noChange,
    browserSupportsWebAuthn,
    () => false,
  );

  const signIn = () =>
    start(async () => {
      onError(null);
      const step = await passkeySignInOptions();
      if (!step.ok) {
        onError(step.message);
        return;
      }
      let response;
      try {
        response = await startAuthentication({
          optionsJSON:
            step.options as unknown as PublicKeyCredentialRequestOptionsJSON,
        });
      } catch (error) {
        // Closed, timed out or no matching key on this phone.
        console.warn('Empreinte annulée ou refusée par le téléphone', error);
        onError(REFUSED);
        return;
      }
      const result = await passkeySignIn(
        { challengeId: step.challengeId, response },
        next,
      );
      // On success the action has already moved to the next page.
      if (result && !result.ok) onError(result.message);
    });

  return { supported, pending, signIn };
}

/** The key left of the 0, on the pad of a phone that has a key. */
export function PasskeyKey({
  onError,
}: {
  onError: (message: string | null) => void;
}) {
  const { supported, pending, signIn } = usePasskeySignIn(onError);
  if (!supported) return <span aria-hidden className="flex-1" />;
  return (
    <button
      type="button"
      onClick={signIn}
      disabled={pending}
      aria-label="Se connecter avec mon empreinte"
      className="flex min-h-[3.375rem] flex-1 items-center justify-center rounded-2xl bg-brand-soft text-brand-ink transition-colors active:bg-brand-soft/70 disabled:opacity-60 [@media(max-height:600px)]:min-h-12"
    >
      <Fingerprint aria-hidden className="size-8" strokeWidth={1.9} />
    </button>
  );
}

/** « Se connecter avec mon empreinte », on the number screen. */
export function PasskeyButton({
  onError,
}: {
  onError: (message: string | null) => void;
}) {
  const { supported, pending, signIn } = usePasskeySignIn(onError);
  if (!supported) return null;
  return (
    <button
      type="button"
      onClick={signIn}
      disabled={pending}
      className="flex min-h-[3.25rem] items-center justify-center gap-2 rounded-full bg-brand-soft px-4 text-base font-extrabold whitespace-nowrap text-brand-ink disabled:opacity-60"
    >
      <Fingerprint aria-hidden className="size-6" strokeWidth={2} />
      {pending ? 'Vérification…' : 'Se connecter avec mon empreinte'}
    </button>
  );
}
