'use client';

import {
  WORKSHOP_STEP_LABELS,
  WORKSHOP_STEPS,
  type OrderDto,
  type WorkshopStep,
} from '@nagaw/shared';
import { useActionState } from 'react';
import { ActionForm } from '@/components/action-form';
import { FormMessage } from '@/components/form-message';
import { initialFormState } from '@/lib/auth/form-state';
import { PAGE_ACTION, PageAction } from '../parts';
import { TradeIcon } from '../trade-icon';
import { setWorkshopStep } from '@/app/espace/commandes/workshop-actions';

const STEPS_FORM = 'etapes-atelier';

const shape = (first: boolean) =>
  first
    ? '[clip-path:polygon(0_0,calc(100%-9px)_0,100%_50%,calc(100%-9px)_100%,0_100%)]'
    : '[clip-path:polygon(0_0,calc(100%-9px)_0,100%_50%,calc(100%-9px)_100%,0_100%,9px_50%)]';

/**
 * Where the outfit is: four arrows (ADR-087). Touching one moves it there,
 * also backwards when someone went too fast.
 */
export function StepArrows({
  organizationId,
  order,
  step,
  canMove,
}: {
  organizationId: string;
  order: OrderDto;
  step: WorkshopStep;
  canMove: boolean;
}) {
  const [state, action, pending] = useActionState(
    setWorkshopStep,
    initialFormState,
  );
  const at = WORKSHOP_STEPS.indexOf(step);
  const look = (index: number) =>
    index === at
      ? 'bg-ink text-canvas'
      : index < at
        ? 'bg-[color-mix(in_srgb,var(--trade)_22%,white)] text-ink'
        : 'bg-surface text-ink-muted';
  return (
    <ActionForm
      id={STEPS_FORM}
      action={action}
      pending={pending}
      className="flex flex-col gap-[10px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="orderId" value={order.id} />
      {state.status === 'error' && <FormMessage state={state} />}
      <ol
        aria-label="Étapes de l’atelier"
        className="grid grid-cols-4 gap-[3px] text-[0.875rem] font-bold"
      >
        {WORKSHOP_STEPS.map((value, index) => (
          <li key={value}>
            {canMove && index !== at ? (
              <button
                type="submit"
                name="step"
                value={value}
                disabled={pending}
                className={`flex h-[44px] w-full items-center justify-center pr-[8px] pl-[10px] focus-visible:underline ${shape(index === 0)} ${look(index)}`}
              >
                <span className="sr-only">Mettre à l’étape </span>
                {WORKSHOP_STEP_LABELS[value]}
              </button>
            ) : (
              <span
                aria-current={index === at ? 'step' : undefined}
                className={`flex h-[44px] items-center justify-center pr-[8px] pl-[10px] ${shape(index === 0)} ${look(index)}`}
              >
                {WORKSHOP_STEP_LABELS[value]}
              </span>
            )}
          </li>
        ))}
      </ol>
    </ActionForm>
  );
}

/** « Marquer « Prêt » »: the gold button, last on the page. */
export function NextStep({ step }: { step: WorkshopStep }) {
  const next = WORKSHOP_STEPS[WORKSHOP_STEPS.indexOf(step) + 1];
  if (!next) return null;
  return (
    <PageAction>
      <button
        type="submit"
        form={STEPS_FORM}
        name="step"
        value={next}
        className={PAGE_ACTION}
      >
        <TradeIcon name="ok" stroke={2.6} />
        Marquer « {WORKSHOP_STEP_LABELS[next]} »
      </button>
    </PageAction>
  );
}
