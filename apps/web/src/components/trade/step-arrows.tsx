'use client';

import { useActionState } from 'react';
import { ActionForm } from '@/components/action-form';
import { FormMessage } from '@/components/form-message';
import type { FormState } from '@/lib/auth/schemas';
import { initialFormState } from '@/lib/auth/form-state';
import { PAGE_ACTION, PageAction } from './parts';
import { TradeIcon, type TradeIconName } from './trade-icon';

// One per order: Next.js keeps the page left behind in the document, and a
// shared id would send the gold button to the other order.
const stepsForm = (orderId: string) => `etapes-${orderId}`;

const shape = (first: boolean) =>
  first
    ? '[clip-path:polygon(0_0,calc(100%-9px)_0,100%_50%,calc(100%-9px)_100%,0_100%)]'
    : '[clip-path:polygon(0_0,calc(100%-9px)_0,100%_50%,calc(100%-9px)_100%,0_100%,9px_50%)]';

/**
 * Where a piece of work is, as arrows (ADR-087, ADR-089). Touching one
 * moves it there, also backwards when someone went too fast.
 */
export function StepArrows({
  organizationId,
  orderId,
  label,
  steps,
  current,
  action: setStep,
}: {
  organizationId: string;
  orderId: string;
  /** « Étapes de l’atelier ». */
  label: string;
  steps: {
    value: string;
    label: string;
    /** Reached another way: the payment. */
    fixed?: boolean;
  }[];
  current: string;
  /** Null when the person may only look. */
  action: ((prev: FormState, formData: FormData) => Promise<FormState>) | null;
}) {
  const [state, action, pending] = useActionState(
    setStep ?? (async (prev: FormState) => prev),
    initialFormState,
  );
  const at = steps.findIndex((step) => step.value === current);
  const look = (index: number) =>
    index === at
      ? 'bg-ink text-canvas'
      : index < at
        ? 'bg-[color-mix(in_srgb,var(--trade)_22%,white)] text-ink'
        : 'bg-surface text-ink-muted';
  return (
    <ActionForm
      id={setStep ? stepsForm(orderId) : undefined}
      action={action}
      pending={pending}
      className="flex flex-col gap-[10px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="orderId" value={orderId} />
      {state.status === 'error' && <FormMessage state={state} />}
      <ol
        aria-label={label}
        className="grid grid-cols-[repeat(4,auto)] gap-[3px] text-[0.875rem] font-bold whitespace-nowrap"
      >
        {steps.map((step, index) => (
          <li key={step.value}>
            {setStep && index !== at && !step.fixed ? (
              <button
                type="submit"
                name="step"
                value={step.value}
                disabled={pending}
                className={`flex h-[44px] w-full items-center justify-center pr-[8px] pl-[10px] focus-visible:underline ${shape(index === 0)} ${look(index)}`}
              >
                <span className="sr-only">Mettre à l’étape </span>
                {step.label}
              </button>
            ) : (
              <span
                aria-current={index === at ? 'step' : undefined}
                className={`flex h-[44px] items-center justify-center pr-[8px] pl-[10px] ${shape(index === 0)} ${look(index)}`}
              >
                {step.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </ActionForm>
  );
}

/** « Marquer « Prêt » »: the gold button, last on the page. */
export function NextStep({
  orderId,
  step,
  label,
  icon = 'ok',
}: {
  orderId: string;
  step: string;
  label: string;
  icon?: TradeIconName;
}) {
  return (
    <PageAction>
      <button
        type="submit"
        form={stepsForm(orderId)}
        name="step"
        value={step}
        className={PAGE_ACTION}
      >
        <TradeIcon name={icon} stroke={2.6} />
        {label}
      </button>
    </PageAction>
  );
}
