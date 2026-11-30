'use client';

import {
  browserSupportsWebAuthn,
  startAuthentication,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { Fingerprint } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useSyncExternalStore,
  useTransition,
} from 'react';
import { passkeySignIn, passkeySignInOptions } from '../passkey-actions';

const noChange = () => () => {};

const REFUSED =
  'Empreinte non reconnue. Réessayez, ou tapez votre code secret.';

type Ready = {
  challengeId: string;
  options: Record<string, unknown>;
  at: number;
};

/**
 * A challenge lives 5 minutes by default (`passkey_challenge_seconds`):
 * one older than this is asked again before the sensor.
 */
const FRESH_MS = 4 * 60 * 1000;

/**
 * Signs in with the fingerprint (ADR-076): the phone shows its own
 * request, the API checks the answer and opens the session.
 *
 * On the pad of a phone that has a key (`early`), the challenge is asked
 * for before the touch, when the key shows: phones (Safari above all)
 * start the sensor only right after a touch, and a trip to the server in
 * between makes them refuse it.
 */
function usePasskeySignIn(
  onError: (message: string | null) => void,
  {
    early,
    credentialId = null,
  }: {
    /** Only where this phone has a key: each challenge is a row in base. */
    early: boolean;
    /**
     * The key made on this phone: named to the browser, it opens the
     * sensor at once, without its list of saved keys and « Continuer ».
     * Once, when the screen shows; Safari refuses without a touch, and
     * then the key on the pad stays, without a message.
     */
    credentialId?: string | null;
  },
) {
  const next = useSearchParams().get('next');
  const [pending, start] = useTransition();
  // Known only in the browser: the server renders without the button.
  const supported = useSyncExternalStore(
    noChange,
    browserSupportsWebAuthn,
    () => false,
  );
  const ready = useRef<Ready | null>(null);

  const prepare = useCallback(async () => {
    const step = await passkeySignInOptions();
    ready.current = step.ok
      ? { challengeId: step.challengeId, options: step.options, at: Date.now() }
      : null;
    return step;
  }, []);

  const signIn = (auto = false) =>
    start(async () => {
      onError(null);
      let step = ready.current;
      // Used once: the next touch takes a new one.
      ready.current = null;
      if (!step || Date.now() - step.at > FRESH_MS) {
        const asked = await prepare();
        ready.current = null;
        if (!asked.ok) {
          onError(asked.message);
          return;
        }
        step = { ...asked, at: Date.now() };
      }
      let response;
      try {
        // Called before any other wait, while the touch still counts.
        const options =
          step.options as unknown as PublicKeyCredentialRequestOptionsJSON;
        response = await startAuthentication({
          optionsJSON: credentialId
            ? {
                ...options,
                allowCredentials: [
                  {
                    id: credentialId,
                    type: 'public-key',
                    transports: ['internal', 'hybrid'],
                  },
                ],
              }
            : options,
        });
      } catch (error) {
        // Closed, timed out or no matching key on this phone.
        console.warn('Empreinte annulée ou refusée par le téléphone', error);
        // Started by the screen, not by a touch: the pad is there, quietly.
        if (!auto) onError(REFUSED);
        if (early) void prepare();
        return;
      }
      const result = await passkeySignIn(
        { challengeId: step.challengeId, response },
        next,
      );
      // On success the action has already moved to the next page.
      if (result && !result.ok) {
        onError(result.message);
        if (early) void prepare();
      }
    });

  // Once per screen: the challenge, then the sensor of this phone.
  const started = useRef(false);
  const autoSignIn = useEffectEvent(() => signIn(true));
  useEffect(() => {
    if (!supported || !early) return;
    void prepare().then((step) => {
      if (step.ok && credentialId && !started.current) {
        started.current = true;
        autoSignIn();
      }
    });
    const timer = window.setInterval(() => void prepare(), FRESH_MS);
    return () => window.clearInterval(timer);
  }, [supported, early, credentialId, prepare]);

  return { supported, pending, signIn: () => signIn() };
}

/** The key left of the 0, on the pad of a phone that has a key. */
export function PasskeyKey({
  credentialId,
  onError,
}: {
  credentialId: string;
  onError: (message: string | null) => void;
}) {
  const { supported, pending, signIn } = usePasskeySignIn(onError, {
    early: true,
    credentialId,
  });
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
  // Shown to anyone on the number screen: the challenge waits for a touch.
  const { supported, pending, signIn } = usePasskeySignIn(onError, {
    early: false,
  });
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
