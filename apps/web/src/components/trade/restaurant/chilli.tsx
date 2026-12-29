'use client';

import { SPICE_LABELS, SPICE_LEVELS, type SpiceLevel } from '@nagaw/shared';

const RED: Record<SpiceLevel, string> = {
  none: '#a9a9a9',
  little: '#f4b315',
  normal: '#e8702a',
  very: '#d8261c',
};

/** « Dose de piment »: four peppers, the kitchen reads the one touched. */
export function ChilliDose({
  value,
  onChange,
}: {
  value: SpiceLevel;
  onChange: (level: SpiceLevel) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Dose de piment"
      className="flex justify-between gap-[6px]"
    >
      {SPICE_LEVELS.map((level) => (
        <button
          key={level}
          type="button"
          aria-label={SPICE_LABELS[level]}
          aria-pressed={value === level}
          onClick={() => onChange(level)}
          className={`flex h-[104px] max-w-[84px] flex-1 items-center justify-center rounded-[20px] ${
            value === level ? 'bg-ink' : 'bg-[#f1f1f1]'
          }`}
        >
          <svg aria-hidden width="44" height="70" viewBox="0 0 44 70">
            <path
              d="M26 16c10 4 12 18 6 32-4 10-14 18-26 20 8-8 8-18 7-28-1-12 4-22 13-24z"
              fill={RED[level]}
            />
            <path
              d="M26 17c0-7 3-11 9-13"
              fill="none"
              stroke={value === level ? '#8fd0a4' : '#195634'}
              strokeWidth="5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      ))}
    </div>
  );
}
