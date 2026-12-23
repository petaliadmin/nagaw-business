'use client';

import { TICKET_TILE } from './parts';

/** « Imprimer / Ticket papier », through the print dialog of the device. */
export function PrintTile() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={TICKET_TILE}
    >
      <b className="metier-title text-[1.25rem]">Imprimer</b>{' '}
      <span className="text-[0.875rem] font-semibold">Ticket papier</span>
    </button>
  );
}
