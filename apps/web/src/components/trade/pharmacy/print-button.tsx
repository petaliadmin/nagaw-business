'use client';

import { PAGE_ACTION, PageAction } from '../parts';
import { TradeIcon } from '../trade-icon';

/** « Imprimer la liste », through the print dialog of the device. */
export function PrintButton({ children }: { children: string }) {
  return (
    <PageAction>
      <button
        type="button"
        onClick={() => window.print()}
        className={PAGE_ACTION}
      >
        <TradeIcon name="print" stroke={2.6} />
        {children}
      </button>
    </PageAction>
  );
}
