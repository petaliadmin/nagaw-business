'use client';

import { useState } from 'react';
import { Chip } from '../parts';

/** Beyond, the chairs would touch: the others are counted, not drawn. */
const DRAWN = 14;
const BOX = 300;

/** « Table à couverts »: touch the chairs that are taken, the number follows. */
export function TableSeats({
  name,
  seats,
  round,
  value,
  onChange,
}: {
  name: string;
  seats: number;
  round: boolean;
  value: number;
  onChange: (guests: number) => void;
}) {
  const drawn = Math.min(seats, DRAWN);
  const [taken, setTaken] = useState<boolean[]>(() =>
    Array.from({ length: drawn }, (_, i) => i < value),
  );
  const more = value - taken.filter(Boolean).length;
  const touch = (index: number) => {
    const next = taken.map((on, i) => (i === index ? !on : on));
    setTaken(next);
    onChange(next.filter(Boolean).length + more);
  };
  const size = drawn > 10 ? 44 : 56;
  const radius = (BOX - size) / 2 - 2;
  const free = seats - value;
  return (
    <div className="flex flex-col gap-[14px]">
      <div
        role="group"
        aria-label={`Chaises, ${name}`}
        className="relative size-[300px] self-center max-[331px]:-mx-[6px]"
      >
        <div
          className={`absolute inset-[66px] flex flex-col items-center justify-center bg-[color-mix(in_srgb,var(--trade)_17%,white)] ${
            round ? 'rounded-full' : 'rounded-[40px]'
          }`}
        >
          <span className="max-w-full truncate px-2 text-[1.0625rem] font-bold">
            {name}
          </span>
          <output className="metier-title text-[4.125rem]">{value}</output>
          <span>{value > 1 ? 'couverts' : 'couvert'}</span>
        </div>
        {taken.map((on, index) => {
          const angle = ((index * 360) / drawn - 90) * (Math.PI / 180);
          return (
            <button
              key={index}
              type="button"
              aria-label={`Chaise ${index + 1}`}
              aria-pressed={on}
              onClick={() => touch(index)}
              style={{
                width: size,
                height: size,
                left: Math.round(BOX / 2 + radius * Math.cos(angle) - size / 2),
                top: Math.round(BOX / 2 + radius * Math.sin(angle) - size / 2),
              }}
              className={`absolute flex items-center justify-center rounded-[20px] ${
                on ? 'bg-trade text-white' : 'bg-line text-ink-muted'
              }`}
            >
              <svg
                aria-hidden
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              >
                <path d="M12 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8M4 21c0-5 3-7 8-7s8 2 8 7" />
              </svg>
            </button>
          );
        })}
      </div>
      <p
        role="status"
        className="rounded-[18px] bg-surface px-[16px] py-[13px] text-[1.0625rem] leading-[1.3] font-bold"
      >
        {value === 0
          ? 'Touchez les chaises occupées'
          : free > 0
            ? `Encore ${free} ${free > 1 ? 'places libres' : 'place libre'}`
            : free === 0
              ? 'Table pleine'
              : `${-free} ${free < -1 ? 'chaises ajoutées' : 'chaise ajoutée'}`}
      </p>
      {(taken.every(Boolean) || more > 0) && (
        <div className="flex flex-wrap gap-[8px]">
          <Chip
            chosen={false}
            disabled={value >= 100}
            onClick={() => onChange(value + 1)}
          >
            Ajouter une chaise
          </Chip>
          {more > 0 && (
            <Chip chosen={false} onClick={() => onChange(value - 1)}>
              En retirer une
            </Chip>
          )}
        </div>
      )}
    </div>
  );
}
