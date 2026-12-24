'use client';

import { SHADES, type Shade } from '@nagaw/shared';

export const SHADE_HEX: Record<Shade, string> = {
  black: '#171312',
  brown: '#3a2218',
  chestnut: '#6a3f26',
  honey: '#b4762f',
  copper: '#a8431c',
  burgundy: '#5e1226',
  blond: '#d9b26a',
  grey: '#9a9a9e',
};
const HEXAGON =
  '[clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]';

/** The shade of a line, beside its name. */
export function ShadeDot({ shade }: { shade: Shade }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-[27px] w-[24px] shrink-0 ${HEXAGON}`}
      style={{ backgroundColor: SHADE_HEX[shade] }}
    />
  );
}

/** « Nuancier »: chosen by eye, found again at the next visit. */
export function ShadePicker({
  name,
  value,
  onChange,
}: {
  /** Of the radio group: one per line. */
  name: string;
  value: Shade | null;
  onChange: (shade: Shade | null) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-[8px]">
      <legend className="mb-1.5 font-semibold">Teinte</legend>
      <div className="grid grid-cols-4 justify-items-center gap-y-[8px]">
        {(Object.entries(SHADES) as [Shade, string][]).map(([shade, label]) => (
          <label
            key={shade}
            title={label}
            className="relative block cursor-pointer rounded-[12px] focus-within:outline-3 focus-within:outline-trade"
          >
            <input
              type="radio"
              name={name}
              checked={value === shade}
              onChange={() => onChange(shade)}
              className="absolute inset-0 z-10 size-full cursor-pointer opacity-0"
            />
            <span
              className={`flex h-[81px] w-[72px] items-center justify-center ${HEXAGON} ${value === shade ? 'bg-gold' : ''}`}
            >
              <span
                className={`h-[63px] w-[56px] ${HEXAGON}`}
                style={{ backgroundColor: SHADE_HEX[shade] }}
              />
            </span>
            <span className="sr-only">{label}</span>
          </label>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <p aria-live="polite" className="metier-title text-[1.5rem]">
          {value ? SHADES[value] : 'Aucune'}
        </p>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="min-h-[44px] px-[8px] font-bold underline"
          >
            Sans teinte
          </button>
        )}
      </div>
    </fieldset>
  );
}
