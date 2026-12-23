'use client';

import dynamic from 'next/dynamic';

/**
 * The frame of a trade, in its own file: a shop without a trade never
 * downloads it (weight budget, Phase 17). Still rendered on the server.
 */
export const TradeShell = dynamic(() =>
  import('./trade-shell').then((mod) => mod.TradeShell),
);
