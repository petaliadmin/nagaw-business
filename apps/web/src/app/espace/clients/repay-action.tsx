'use client';

import type { CustomerDetailDto } from '@nagaw/shared';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { SheetLoading } from '@/components/contacts/contact-actions';
import { PAGE_ACTION, PageAction } from '@/components/trade/parts';
import { TradeIcon } from '@/components/trade/trade-icon';
import { BottomSheet } from '@/components/ui/bottom-sheet';

// Loaded when the sheet opens: the page stays light (performance budget).
const RepaymentForm = dynamic(
  () => import('./customer-forms').then((mod) => mod.RepaymentForm),
  { ssr: false, loading: SheetLoading },
);

/** « Il a payé »: the gold button of a customer who owes (ADR-085). */
export function RepayAction({
  organizationId,
  currency,
  customer,
}: {
  organizationId: string;
  currency: string;
  customer: CustomerDetailDto;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageAction>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={PAGE_ACTION}
        >
          <TradeIcon name="cash" stroke={2.6} />
          Il a payé
        </button>
      </PageAction>
      <BottomSheet
        open={open}
        title={`${customer.name} a payé`}
        onClose={() => setOpen(false)}
      >
        <RepaymentForm
          organizationId={organizationId}
          currency={currency}
          customer={customer}
        />
      </BottomSheet>
    </>
  );
}
