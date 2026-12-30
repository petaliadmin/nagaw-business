import {
  monthName,
  monthShort,
  type FeeState,
  type YearSquare,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { tradeMoney } from '../money';

const LOOK: Record<FeeState, string> = {
  paid: 'border-trade bg-trade text-night',
  late: 'border-danger-ink bg-danger-soft text-danger-ink',
  due: 'border-warning-ink bg-warning-soft text-warning-ink',
  coming: 'border-line bg-canvas text-ink-muted',
};
const WORDS: Record<FeeState, string> = {
  paid: '✓ Payé',
  late: '! En retard',
  due: 'À payer',
  coming: 'À venir',
};
const HEARD: Record<FeeState, string> = {
  paid: 'payé',
  late: 'en retard',
  due: 'à payer',
  coming: 'à venir',
};

/** « Année en cases »: the whole year at a glance, a month to pay it. */
export function YearSquares({
  squares,
  currency,
  hrefOf,
}: {
  squares: YearSquare[];
  currency: string;
  /** Null for who does not receive money. */
  hrefOf: ((month: string) => string) | null;
}) {
  return (
    <ul
      aria-label="Année"
      className="grid grid-cols-3 gap-[9px] sm:grid-cols-5"
    >
      {squares.map(({ month, amount, remaining, state }) => {
        const shape = `flex min-h-[84px] flex-col items-center justify-center gap-[1px] rounded-[18px] border-3 px-[4px] text-center ${LOOK[state]}`;
        const inside: ReactNode = (
          <>
            <b className="text-[1.0625rem]">
              <span aria-hidden>{monthShort(month)}</span>
              <span className="sr-only">
                {monthName(month)}, {HEARD[state]},
              </span>
            </b>
            <span className="text-[0.875rem] font-semibold">
              {tradeMoney(remaining || amount, currency)}
            </span>
            <span aria-hidden className="text-[0.875rem] font-semibold">
              {remaining > 0 && remaining < amount ? 'Il reste' : WORDS[state]}
            </span>
          </>
        );
        return (
          <li key={month}>
            {hrefOf && remaining > 0 ? (
              <Link href={hrefOf(month)} prefetch={false} className={shape}>
                {inside}
              </Link>
            ) : (
              <span className={shape}>{inside}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
