'use client';

import type { PupilDto } from '@nagaw/shared';
import { useActionState, useState } from 'react';
import { callRoll } from '@/app/espace/classes/actions';
import { ActionForm } from '@/components/action-form';
import { FormMessage } from '@/components/form-message';
import { initialFormState } from '@/lib/auth/form-state';
import { pupilInitials } from '@/lib/school';
import { PAGE_ACTION, PageAction } from '../parts';
import { TradeIcon } from '../trade-icon';

/** « Appel en un geste »: everybody is there, the absent are touched. */
export function RollCall({
  organizationId,
  classId,
  className,
  pupils,
  absent: known,
}: {
  organizationId: string;
  classId: string;
  className: string;
  pupils: PupilDto[];
  /** Null: not called yet today. */
  absent: string[] | null;
}) {
  const [state, action, pending] = useActionState(callRoll, initialFormState);
  const [absent, setAbsent] = useState<string[]>(known ?? []);
  const present = pupils.length - absent.length;
  const saved =
    known !== null &&
    known.length === absent.length &&
    known.every((id) => absent.includes(id));
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="absent" value={JSON.stringify(absent)} />
      {state.status === 'error' && <FormMessage state={state} />}
      <div
        role="group"
        aria-label="Touchez les absents"
        className="grid grid-cols-4 justify-items-center gap-y-[10px] sm:grid-cols-6 lg:grid-cols-10"
      >
        {pupils.map((pupil) => {
          const away = absent.includes(pupil.studentId);
          return (
            <button
              key={pupil.studentId}
              type="button"
              aria-pressed={away}
              aria-label={`${pupil.firstName} ${pupil.lastName}, absent`}
              onClick={() =>
                setAbsent(
                  away
                    ? absent.filter((id) => id !== pupil.studentId)
                    : [...absent, pupil.studentId],
                )
              }
              className="flex w-[72px] flex-col items-center gap-[2px]"
            >
              <span
                className={`flex h-[81px] w-[72px] items-center justify-center text-[1.25rem] font-bold [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)] ${
                  away
                    ? 'bg-line text-ink-muted line-through'
                    : 'bg-trade text-night'
                }`}
              >
                {pupilInitials(pupil)}
              </span>
              <span className="w-full truncate text-center text-[0.875rem]">
                {pupil.firstName}
              </span>
            </button>
          );
        })}
      </div>
      <p aria-live="polite">
        <span className="block font-semibold">Présents en {className}</span>
        <b className="metier-title block text-[2.375rem]">
          {present} sur {pupils.length}
        </b>
      </p>
      <PageAction>
        <button
          type="submit"
          disabled={pending || saved}
          className={PAGE_ACTION}
        >
          <TradeIcon name="ok" stroke={2.8} />
          {pending
            ? 'Enregistrement…'
            : saved
              ? 'Appel enregistré'
              : 'Enregistrer l’appel'}
        </button>
      </PageAction>
    </ActionForm>
  );
}
