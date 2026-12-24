'use client';

import { TradeIcon } from '../trade-icon';

/** « Imprimer »: the four columns on paper, for the wall of the workshop. */
export function PrintBoard() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="hidden h-[50px] items-center gap-[9px] rounded-[18px] border-2 border-ink px-[20px] text-[1.125rem] font-bold hover:bg-trade-card md:flex print:hidden"
    >
      <TradeIcon name="print" size={22} stroke={2.6} />
      Imprimer
    </button>
  );
}
