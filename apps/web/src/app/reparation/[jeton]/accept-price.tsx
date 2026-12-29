'use client';

import { useActionState } from 'react';
import { ActionForm } from '@/components/action-form';
import { FormMessage } from '@/components/form-message';
import { TRADE_ACTION } from '@/components/trade/parts';
import { TradeIcon } from '@/components/trade/trade-icon';
import { initialFormState } from '@/lib/auth/form-state';
import { acceptRepairPrice } from './actions';

export function AcceptPrice({
  token,
  total,
  label,
}: {
  token: string;
  total: number;
  label: string;
}) {
  const [state, action, pending] = useActionState(
    acceptRepairPrice,
    initialFormState,
  );
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-col gap-[10px]"
    >
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="total" value={total} />
      {state.status === 'error' && <FormMessage state={state} />}
      <button type="submit" disabled={pending} className={TRADE_ACTION}>
        <TradeIcon name="ok" stroke={2.6} />
        {pending ? 'Un instant…' : label}
      </button>
    </ActionForm>
  );
}
