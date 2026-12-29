const HEXAGON = 'M50 0 100 28v56L50 112 0 84V28z';

/** « Garantie vivante »: the contour empties with the days (ADR-091). */
export function WarrantyRing({
  days,
  percent,
  small = false,
}: {
  days: number;
  percent: number;
  small?: boolean;
}) {
  return (
    <span
      className={`relative flex shrink-0 flex-col items-center justify-center ${
        small ? 'h-[58px] w-[52px]' : 'h-[224px] w-[200px]'
      }`}
    >
      <svg
        aria-hidden
        viewBox="-9 -9 118 130"
        className="absolute inset-0 size-full"
        fill="none"
        strokeWidth="11"
        strokeLinejoin="round"
      >
        <path d={HEXAGON} className="stroke-line" />
        {percent > 0 && (
          <path
            d={HEXAGON}
            className="stroke-trade"
            pathLength="100"
            strokeDasharray={`${percent} 100`}
          />
        )}
      </svg>
      <b
        className={`metier-title relative ${small ? 'text-[1rem]' : 'text-[3.25rem]'}`}
      >
        {days}
      </b>
      <span
        className={
          small ? 'sr-only' : 'relative text-[1.0625rem] leading-none font-bold'
        }
      >
        {days > 1 ? 'jours restants' : 'jour restant'}
      </span>
    </span>
  );
}
