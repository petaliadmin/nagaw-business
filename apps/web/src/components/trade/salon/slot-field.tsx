'use client';

import {
  durationText,
  hoursText,
  minutesOf,
  overlaps,
  timeOf,
  type SalonSettingsDto,
} from '@nagaw/shared';
import { useEffect, useState } from 'react';
import type { TakenSlot } from '@/app/espace/commandes/occupation/route';
import { CONTROL, FormField } from '@/components/form-field';
import { slotWords } from '@/lib/salon';
import { Chip, TradeNote } from '../parts';

const LENGTHS = [
  15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480, 600, 720,
];
const EVERY = 30;

export interface Slot {
  day: string;
  time: string;
  /** '' : whoever is free. */
  staffId: string;
  minutes: number;
}

/**
 * With whom and when: the hours already taken by that person cannot be
 * touched. The API has the last word (SLOT_TAKEN).
 */
export function SlotField({
  value,
  onChange,
  today,
  now,
  staff,
  settings,
  ignoreOrderId,
  errors = {},
}: {
  value: Slot;
  onChange: (slot: Slot) => void;
  today: string;
  now: string;
  staff: { id: string; name: string }[];
  settings: Pick<SalonSettingsDto, 'opensAt' | 'closesAt'>;
  /** An appointment that moves does not get in its own way. */
  ignoreOrderId?: string;
  errors?: Record<string, string>;
}) {
  const { day, time, staffId, minutes } = value;
  // The answer keeps its day: a late one never colours another day.
  const [answer, setAnswer] = useState<{
    day: string;
    taken: TakenSlot[] | null;
  }>({ day: '', taken: [] });
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const control = new AbortController();
    fetch(`/espace/commandes/occupation?jour=${day}`, {
      signal: control.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        setAnswer({ day, taken: (await response.json()) as TakenSlot[] });
      })
      .catch((error: unknown) => {
        if (control.signal.aborted) return;
        console.error('Heures prises inconnues', error);
        setAnswer({ day, taken: null });
      });
    return () => control.abort();
  }, [day]);
  const known = answer.day === day;
  const taken = (known ? (answer.taken ?? []) : []).filter(
    (slot) => slot.orderId !== ignoreOrderId && slot.staffId === staffId,
  );
  const clash = (start: number) =>
    staffId === ''
      ? undefined
      : taken.find((slot) => overlaps({ start, minutes }, slot));

  const opens = minutesOf(settings.opensAt);
  const closes = minutesOf(settings.closesAt);
  const starts = new Set<number>();
  for (let start = opens; start < closes; start += EVERY) starts.add(start);
  // An hour chosen elsewhere stays among the choices.
  if (time) starts.add(minutesOf(time));
  const lengths = LENGTHS.includes(minutes)
    ? LENGTHS
    : [...LENGTHS, minutes].sort((a, b) => a - b);
  const person = staff.find((p) => p.id === staffId);
  const busy = time ? clash(minutesOf(time)) : undefined;
  const late = time && minutesOf(time) + minutes > closes;

  return (
    <div className="flex flex-col gap-[14px]">
      <input type="hidden" name="staffId" value={staffId} />
      <input type="hidden" name="dueTime" value={time} />
      {staff.length > 0 && (
        <div role="group" aria-label="Avec qui">
          <p className="mb-[4px] font-semibold">Avec qui</p>
          <div className="flex flex-wrap gap-[6px]">
            {staff.map((p) => (
              <Chip
                key={p.id}
                chosen={staffId === p.id}
                className="px-[14px]"
                onClick={() => onChange({ ...value, staffId: p.id })}
              >
                {p.name}
              </Chip>
            ))}
            <Chip
              chosen={staffId === ''}
              className="px-[14px]"
              onClick={() => onChange({ ...value, staffId: '' })}
            >
              Peu importe
            </Chip>
          </div>
          {errors.staffId && (
            <p className="mt-1.5 font-medium text-danger-ink">
              {errors.staffId}
            </p>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-[10px]">
        <FormField
          label="Jour"
          name="dueOn"
          type="date"
          min={today}
          value={day}
          onChange={(event) =>
            onChange({ ...value, day: event.currentTarget.value })
          }
          error={errors.dueOn}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="durationMinutes" className="font-semibold">
            Durée
          </label>
          <select
            id="durationMinutes"
            name="durationMinutes"
            value={minutes}
            onChange={(event) =>
              onChange({ ...value, minutes: Number(event.currentTarget.value) })
            }
            className={CONTROL}
          >
            {lengths.map((length) => (
              <option key={length} value={length}>
                {durationText(length)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div role="group" aria-label="Heure">
        <p className="mb-[4px] font-semibold">Heure</p>
        <div className="grid grid-cols-4 gap-[6px] md:grid-cols-6">
          {[...starts]
            .sort((a, b) => a - b)
            .map((start) => {
              const text = timeOf(start);
              const other = clash(start);
              const past = day === today && text < now && text !== time;
              return (
                <Chip
                  key={text}
                  chosen={time === text}
                  disabled={past || (other !== undefined && time !== text)}
                  className="disabled:border-line disabled:bg-surface disabled:font-normal disabled:text-ink-muted"
                  onClick={() => onChange({ ...value, time: text })}
                >
                  {hoursText(text)}
                  {other && <span className="sr-only">, pris</span>}
                </Chip>
              );
            })}
        </div>
        {errors.dueTime && (
          <p className="mt-1.5 font-medium text-danger-ink">{errors.dueTime}</p>
        )}
      </div>
      <div role="status">
        {known && answer.taken === null ? (
          <TradeNote tone="warning" icon="warn">
            Les heures déjà prises ne s’affichent pas. L’heure sera vérifiée à
            l’enregistrement.
          </TradeNote>
        ) : busy ? (
          <TradeNote tone="danger" icon="cross">
            {person?.name} est avec {busy.name}, de{' '}
            {slotWords(timeOf(busy.start), busy.minutes)}.
          </TradeNote>
        ) : (
          time && (
            <TradeNote
              tone={late ? 'warning' : 'success'}
              icon={late ? 'clock' : 'ok'}
            >
              De {slotWords(time, minutes)}
              {person ? `, avec ${person.name}` : ''}.
              {late && ' C’est après la fermeture.'}
            </TradeNote>
          )
        )}
      </div>
    </div>
  );
}
