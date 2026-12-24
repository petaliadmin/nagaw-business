'use client';

import {
  MAIN_MEASURES,
  MEASURE_KEYS,
  MEASURES,
  type MeasureKey,
  type Measures,
} from '@nagaw/shared';
import { useId, useRef, useState } from 'react';

/** Where the tape goes on the body, for each of the main measures. */
const LINES: Partial<Record<MeasureKey, string>> = {
  shoulders: 'M28 54h62',
  chest: 'M36 86h46',
  waist: 'M38 118h42',
  hips: 'M34 150h50',
  length: 'M110 50v212M104 50h12M104 262h12',
};
const PLACES: Partial<Record<MeasureKey, string>> = {
  shoulders: 'inset-x-0 top-[32px] h-[44px]',
  chest: 'inset-x-0 top-[76px] h-[26px]',
  waist: 'inset-x-0 top-[104px] h-[28px]',
  hips: 'inset-x-0 top-[134px] h-[36px]',
  length: 'right-[-6px] top-[172px] h-[90px] w-[30px]',
};

const written = (value: number | undefined) =>
  value === undefined ? '' : String(value).replace('.', ',');

/** « 102,5 » as a number of centimetres; null when empty or unreadable. */
export function readMeasure(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() === '' || !Number.isFinite(value) ? null : value;
}

/**
 * The body and its measures (ADR-087): touching the body leads to the field,
 * and the field shows the place on the body. Fields `m-<measure>`.
 */
export function MeasureFields({
  initial,
  errors = {},
  onChange,
}: {
  initial: Measures;
  errors?: Record<string, string>;
  onChange?: () => void;
}) {
  const ids = useId();
  const [current, setCurrent] = useState<MeasureKey | null>(null);
  const fields = useRef<HTMLDivElement>(null);
  const others = MEASURE_KEYS.filter((key) => !MAIN_MEASURES.includes(key));

  const field = (key: MeasureKey) => {
    const error = errors[`measures.${key}`];
    return (
      <div key={key} className="flex flex-col gap-[4px]">
        <label
          htmlFor={`${ids}-${key}`}
          className="text-[0.9375rem] leading-[1.25] font-semibold"
        >
          {MEASURES[key]}
          <span className="sr-only"> en centimètres</span>
        </label>
        <span
          className={`flex h-[46px] items-center rounded-[18px] border-2 px-[12px] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-trade ${
            error ? 'border-danger' : 'border-ink'
          }`}
        >
          <input
            id={`${ids}-${key}`}
            name={`m-${key}`}
            data-measure={key}
            inputMode="decimal"
            autoComplete="off"
            maxLength={5}
            defaultValue={written(initial[key])}
            onFocus={() => setCurrent(key)}
            onChange={onChange}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${ids}-${key}-error` : undefined}
            className="w-[20px] min-w-0 flex-1 bg-transparent text-[1.1875rem] font-bold tabular-nums outline-none"
          />
          <span aria-hidden className="text-ink-muted">
            cm
          </span>
        </span>
        {error && (
          <p
            id={`${ids}-${key}-error`}
            className="text-[0.9375rem] font-medium text-danger-ink"
          >
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <div ref={fields} className="flex flex-col gap-[14px]">
      <div className="flex items-center gap-[18px]">
        <div className="relative h-[270px] w-[118px] shrink-0">
          <svg aria-hidden width="118" height="270" viewBox="0 0 118 270">
            <g fill="color-mix(in srgb, var(--trade) 28%, white)">
              <circle cx="59" cy="24" r="19" />
              <path d="M34 50h50l22 70-12 6-15-38v52l10 116H66l-7-92-7 92H29l10-116V88l-15 38-12-6z" />
            </g>
            {MAIN_MEASURES.map((key) => (
              <path
                key={key}
                d={LINES[key]}
                fill="none"
                stroke={
                  key === current || key === 'length'
                    ? 'var(--ink)'
                    : 'var(--trade-link)'
                }
                strokeWidth={key === current ? 8 : key === 'length' ? 3 : 4}
                strokeLinecap="round"
              />
            ))}
          </svg>
          {/* A shortcut for the finger; the fields say the same. */}
          {MAIN_MEASURES.map((key) => (
            <button
              key={key}
              type="button"
              aria-hidden
              tabIndex={-1}
              onClick={() =>
                fields.current
                  ?.querySelector<HTMLInputElement>(`[data-measure=${key}]`)
                  ?.focus()
              }
              className={`absolute ${PLACES[key]}`}
            />
          ))}
        </div>
        <div className="grid min-w-0 flex-1 gap-[8px]">
          {MAIN_MEASURES.map(field)}
        </div>
      </div>
      <details open={others.some((key) => initial[key] !== undefined)}>
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center text-[1rem] font-bold text-trade-link [&::-webkit-details-marker]:hidden">
          Autres mesures
        </summary>
        <div className="grid grid-cols-2 gap-[10px] pt-[4px] md:grid-cols-3">
          {others.map(field)}
        </div>
      </details>
    </div>
  );
}
