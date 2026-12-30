/**
 * The icons of the trades (ADR-085), drawn on a 24 × 24 grid with one round
 * stroke. The same drawings as the mock-ups: lucide has no exact match.
 */
const PATHS = {
  till: 'M4 10h16v10H4zM7 10V4h10v6M9 14h6',
  list: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  box: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9',
  people:
    'M9 5a3 3 0 1 0 0 6 3 3 0 1 0 0-6M3 20c0-4 2.5-6 6-6s6 2 6 6M16 5.5a3 3 0 0 1 0 5M18 14.5c2 .8 3 2.7 3 5.5',
  book: 'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14',
  cart: 'M3 4h3l2.5 11h9L20 8H7M9.5 19.5v.5M16.5 19.5v.5',
  cash: 'M3 6h18v12H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5',
  shop: 'M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5',
  chart: 'M4 20h16M7 20v-7M12 20V5M17 20v-10',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  phone: 'M7 3h10v18H7zM11 18h2',
  wrench:
    'M14 7a4 4 0 0 1 5-4l-2.5 3 1.5 1.5 3-2.5a4 4 0 0 1-5 5L8 18a2 2 0 0 1-3-3z',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 19h1',
  shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14M16 16l5 5',
  scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10',
  calc: 'M6 3h12v18H6zM9 7h6M9 12v.1M12 12v.1M15 12v.1M9 16v.1M12 16v.1M15 16v.1',
  back: 'M15 5l-7 7 7 7',
  apps: 'M5 5h.1M12 5h.1M19 5h.1M5 12h.1M12 12h.1M19 12h.1M5 19h.1M12 19h.1M19 19h.1',
  ok: 'M4 12l5 5L20 6',
  warn: 'M12 5v9M12 18.5v.1',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  send: 'M4 12l16-8-5 16-3-6z',
  print: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16M12 8v4l3 2',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  plus: 'M12 5v14M5 12h14',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  minus: 'M5 12h14',
  table: 'M3 9h18M6 9v10M18 9v10M12 9v5',
  pot: 'M5 10h14v8a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM3 10h18M9 6c0-2 2-1 2-3M14 6c0-2 2-1 2-3',
  truck: 'M2 6h12v10H2zM14 10h4l4 3v3h-8zM6.5 18.5v.5M17.5 18.5v.5',
  move: 'M4 8h15l-4-4M20 16H5l4 4',
  tape: 'M3 8h18v8H3zM7 8v4M11 8v3M15 8v4M19 8v3',
  star: 'M12 4l2.4 5 5.6.7-4 3.9 1 5.4-5-2.7-5 2.7 1-5.4-4-3.9 5.6-.7z',
  scissors:
    'M6 3l10 13M18 3 8 16M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M20 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  cross: 'M6 6l12 12M18 6 6 18',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
} as const;

export type TradeIconName = keyof typeof PATHS;

export function TradeIcon({
  name,
  size = 24,
  stroke = 2.2,
  className = '',
}: {
  name: TradeIconName;
  size?: number;
  stroke?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      // The nine dots of « Tous les outils » are strokes of no length.
      strokeWidth={name === 'apps' ? 4 : stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
