'use client';

import { CHECK_POINT_KEYS, CHECK_POINTS, type CheckPoint } from '@nagaw/shared';
import { useActionState, useState } from 'react';
import { recordCheck } from '@/app/espace/telephones/actions';
import { ActionForm } from '@/components/action-form';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { initialFormState } from '@/lib/auth/form-state';
import { TradeNote } from '../parts';

/** « Contrôle en 12 points »: a point that works turns blue (ADR-091). */
export function CheckForm({
  organizationId,
  handsetId,
}: {
  organizationId: string;
  handsetId: string;
}) {
  const [state, action, pending] = useActionState(
    recordCheck,
    initialFormState,
  );
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [points, setPoints] = useState<CheckPoint[]>([]);
  // Recorded: the next check is another one.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.status === 'success') {
      setPoints([]);
      setOperationId(crypto.randomUUID());
    }
  }
  const left = CHECK_POINT_KEYS.length - points.length;
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="handsetId" value={handsetId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input type="hidden" name="points" value={points.join(',')} />
      <FormMessage state={state} />
      <div
        role="group"
        aria-label="Touchez ce qui marche"
        className="grid grid-cols-3 justify-items-center gap-y-[6px] min-[390px]:grid-cols-4 md:max-w-[380px]"
      >
        {CHECK_POINT_KEYS.map((key) => {
          const on = points.includes(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setPoints(
                  on ? points.filter((p) => p !== key) : [...points, key],
                )
              }
              className="group outline-none"
            >
              <span
                className={`flex h-[88px] w-[78px] items-center justify-center text-[0.875rem] font-bold text-night underline-offset-4 [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)] group-focus-visible:underline ${
                  on ? 'bg-[#3197cf]' : 'bg-[#e1e1e1]'
                }`}
              >
                {CHECK_POINTS[key]}
              </span>
            </button>
          );
        })}
      </div>
      <p>
        <span className="block font-semibold">Validés</span>
        <b className="metier-title block text-[2.25rem]">
          {points.length} sur 12
        </b>
      </p>
      <TradeNote
        tone={left === 0 ? 'success' : 'warning'}
        icon={left === 0 ? 'ok' : 'warn'}
      >
        {left === 0 ? 'Bon pour la vente' : `Encore ${left} à vérifier`}
      </TradeNote>
      {points.length > 0 && (
        <SubmitButton pendingLabel="Enregistrement…">
          Enregistrer le contrôle
        </SubmitButton>
      )}
    </ActionForm>
  );
}
