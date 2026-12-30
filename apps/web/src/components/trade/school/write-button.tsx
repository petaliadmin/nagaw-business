'use client';

import { startTransition, useActionState } from 'react';
import { markReminded } from '@/app/espace/classes/actions';
import { initialFormState } from '@/lib/auth/form-state';
import { TradeIcon } from '../trade-icon';

/** Opens WhatsApp with the message ready; a reminder is remembered. */
export function WriteButton({
  href,
  name,
  remind,
}: {
  /** Null without a number. */
  href: string | null;
  name: string;
  /** The family to note as reminded; an absence is not a reminder. */
  remind?: { organizationId: string; customerId: string };
}) {
  const [state, mark] = useActionState(markReminded, initialFormState);
  if (!href)
    return (
      <span className="w-[48px] shrink-0 text-center text-[0.875rem] leading-[1.1] text-ink-muted">
        Sans tél.
      </span>
    );
  return (
    <span className="flex shrink-0 flex-col items-center">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Écrire à ${name} sur WhatsApp`}
        onClick={() => {
          if (!remind) return;
          const data = new FormData();
          data.set('organizationId', remind.organizationId);
          data.set('customerId', remind.customerId);
          startTransition(() => mark(data));
        }}
        className="flex size-[48px] items-center justify-center rounded-[24px] bg-trade-tile text-trade-link hover:bg-trade-card"
      >
        <TradeIcon name="send" />
      </a>
      {state.status === 'error' && (
        <span role="alert" className="text-[0.875rem] text-danger-ink">
          Non noté
        </span>
      )}
    </span>
  );
}
