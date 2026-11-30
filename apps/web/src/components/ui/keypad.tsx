import { Delete } from 'lucide-react';
import type { ReactNode } from 'react';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

/**
 * The digit keys of the app (ADR-063): the same big grey keys to type a
 * secret code, an expense or an amount, as in mobile money apps.
 */
export function Keypad({
  onPress,
  disabled = false,
  eraseDisabled = false,
  label = 'Pavé numérique',
  compact = false,
  leftKey,
}: {
  /** A digit, or `del` to erase the last one. */
  onPress: (key: string) => void;
  disabled?: boolean;
  eraseDisabled?: boolean;
  label?: string;
  /**
   * Smaller keys, so a whole sign-in screen fits without scrolling
   * (54 px, 48 px on short screens, never under 44 px).
   */
  compact?: boolean;
  /** Fills the empty place left of the 0 (the fingerprint, ADR-076). */
  leftKey?: ReactNode;
}) {
  const size = compact
    ? 'min-h-[3.375rem] rounded-2xl text-[1.625rem] [@media(max-height:600px)]:min-h-12'
    : 'min-h-16 rounded-[22px] text-[1.625rem]';
  return (
    <div
      role="group"
      aria-label={label}
      className={`grid w-full grid-cols-3 ${compact ? 'gap-2' : 'gap-3'}`}
    >
      {KEYS.map((key, index) =>
        key === '' ? (
          leftKey ? (
            <div key="left" className="flex">
              {leftKey}
            </div>
          ) : (
            <span key={`blank-${index}`} aria-hidden />
          )
        ) : (
          <button
            key={key}
            type="button"
            onClick={() => onPress(key)}
            disabled={disabled || (key === 'del' && eraseDisabled)}
            aria-label={key === 'del' ? 'Effacer un chiffre' : undefined}
            className={`flex items-center justify-center font-extrabold tabular-nums transition-colors active:bg-line disabled:opacity-50 ${size} ${
              key === 'del' ? 'bg-canvas text-ink' : 'bg-surface'
            }`}
          >
            {key === 'del' ? (
              <Delete aria-hidden className="size-7" strokeWidth={2.2} />
            ) : (
              key
            )}
          </button>
        ),
      )}
    </div>
  );
}
