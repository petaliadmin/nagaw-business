'use client';

import { dishTimer, type TicketDto, type TimerState } from '@nagaw/shared';
import { useNow } from './clock';

const RING: Record<TimerState, string> = {
  calm: '#1f8a54',
  soon: '#f4b315',
  late: '#d8261c',
};
const WORDS: Record<TimerState, [string, string]> = {
  calm: ['bg-sales-soft text-sales-ink', 'Tout va bien'],
  soon: ['bg-warning-soft text-warning-ink', 'Préparez le service'],
  late: ['bg-danger-soft text-danger-ink', 'À servir maintenant'],
};

/** « Minuteur de plat »: green, then gold, then red. */
export function DishTimer({
  ticket,
  warnMinutes,
  now: initial,
}: {
  ticket: Pick<TicketDto, 'sentAt' | 'minutes'>;
  warnMinutes: number;
  now: string;
}) {
  const now = useNow(initial);
  const { elapsed, left, state } = dishTimer(ticket, now, warnMinutes);
  const [tone, words] = WORDS[state];
  return (
    <div className="flex flex-col gap-[14px]">
      <div
        role="timer"
        className="relative size-[176px] self-center"
        aria-label={
          left < 0
            ? `${-left} minutes de retard`
            : `${left} minutes restantes sur ${ticket.minutes}`
        }
      >
        <svg aria-hidden width="176" height="176" viewBox="0 0 236 236">
          <circle
            cx="118"
            cy="118"
            r="100"
            fill="none"
            stroke="#ededed"
            strokeWidth="24"
          />
          {elapsed > 0 && (
            <circle
              cx="118"
              cy="118"
              r="100"
              fill="none"
              stroke={RING[state]}
              strokeWidth="24"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray={`${Math.min(100, (elapsed / ticket.minutes) * 100)} 100`}
              transform="rotate(-90 118 118)"
            />
          )}
        </svg>
        <span
          aria-hidden
          className="absolute inset-0 flex flex-col items-center justify-center"
        >
          <b className="metier-title text-[2.875rem]">{Math.abs(left)}</b>
          <span className="text-[0.9375rem] font-bold">
            {left < 0 ? 'min de retard' : 'min restantes'}
          </span>
        </span>
      </div>
      <p
        className={`rounded-[18px] px-[16px] py-[13px] text-[1.0625rem] font-bold ${tone}`}
      >
        {words}
      </p>
    </div>
  );
}
