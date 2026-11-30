'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { useActionFormPending } from '@/components/action-form';
import { Keypad } from '@/components/ui/keypad';

const LENGTH = 4;

/**
 * The secret code typed on big digit keys, as in mobile money apps
 * (ADR-059). The form is sent as soon as the fourth digit is typed; the
 * code is then cleared, so a wrong one is typed again from the start.
 * A computer keyboard types too (digits, Backspace).
 */
export function PinPad({
  label = 'Code secret (4 chiffres)',
  name = 'pin',
  error,
  compact = false,
  hideLabel = false,
  leftKey,
  onComplete,
  below,
}: {
  label?: string;
  name?: string;
  error?: string;
  /** Smaller keys: a sign-in screen fits without scrolling. */
  compact?: boolean;
  /** The page's title already says it: the label is for screen readers. */
  hideLabel?: boolean;
  /** Left of the 0: the fingerprint (ADR-076). */
  leftKey?: ReactNode;
  /**
   * Called with the four digits instead of sending the form, when the
   * code is used by the page itself (activating the fingerprint).
   */
  onComplete?: (pin: string) => void;
  /** Between the dots and the keys (« Code oublié ? »). */
  below?: ReactNode;
}) {
  const [pin, setPin] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const pending = useActionFormPending();
  const labelId = useId();
  const errorId = useId();

  const press = useCallback(
    (key: string) => {
      if (pending) return;
      if (key === 'erase') {
        setPin((p) => p.slice(0, -1));
        return;
      }
      const next = (pin + key).slice(0, LENGTH);
      if (next.length < LENGTH) {
        setPin(next);
        return;
      }
      if (onComplete) {
        setPin('');
        onComplete(next);
        return;
      }
      // The form reads the field while it is submitted: the fourth digit
      // must be in it first.
      flushSync(() => setPin(next));
      input.current?.form?.requestSubmit();
      setPin('');
    },
    [pin, pending, onComplete],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^[0-9]$/.test(event.key)) press(event.key);
      else if (event.key === 'Backspace') press('erase');
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [press]);

  // While the code is checked, it shows as fully typed.
  const typed = pending ? LENGTH : pin.length;
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={error ? errorId : undefined}
      className={`flex w-full flex-col items-center ${compact ? 'gap-2' : 'gap-4'}`}
    >
      <p
        id={labelId}
        className={hideLabel ? 'sr-only' : 'text-base font-semibold'}
      >
        {label}
      </p>
      <input ref={input} type="hidden" name={name} value={pin} />
      <div
        aria-hidden
        className={`flex gap-[1.125rem] ${error && !pending && pin === '' ? 'animate-[shake_.3s_ease-in-out_2]' : ''}`}
      >
        {Array.from({ length: LENGTH }, (_, i) => (
          <span
            key={i}
            className={`size-5 rounded-full border-[2.5px] ${
              error && !pending && pin === ''
                ? 'border-danger-strong bg-danger-strong'
                : i < typed
                  ? 'border-ink bg-ink'
                  : 'border-line-strong'
            }`}
          />
        ))}
      </div>
      <p
        role="status"
        className={`text-sm text-ink-muted ${compact ? 'min-h-5' : 'min-h-6'}`}
      >
        {pending ? 'Vérification du code…' : null}
        <span className="sr-only">
          {pending ? '' : `${pin.length} chiffre(s) sur ${LENGTH}`}
        </span>
      </p>
      {error && (
        <p
          id={errorId}
          className="rounded-2xl bg-danger-soft px-3 py-1.5 text-center text-base font-bold text-danger-ink"
        >
          {error}
        </p>
      )}
      {below}
      {compact && <div className="min-h-0 flex-1" />}
      <Keypad
        label="Touches du code"
        onPress={(key) => press(key === 'del' ? 'erase' : key)}
        disabled={pending}
        eraseDisabled={pin.length === 0}
        compact={compact}
        leftKey={leftKey}
      />
    </div>
  );
}
