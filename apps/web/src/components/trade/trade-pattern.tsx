import { useId, type CSSProperties } from 'react';

/** The pattern of the trade, chosen by `data-metier`. Decoration only. */
export function TradePattern({
  scale,
  color,
  className = '',
}: {
  scale: number;
  color: string;
  className?: string;
}) {
  const id = useId();
  return (
    <svg
      aria-hidden
      className={`pointer-events-none absolute ${className}`}
      style={{ fill: color } as CSSProperties}
    >
      <defs>
        <pattern
          id={id}
          width="40"
          height="40"
          patternUnits="userSpaceOnUse"
          patternTransform={`scale(${scale})`}
        >
          <g className="trade-dots">
            <circle cx="10" cy="10" r="4" />
            <circle cx="30" cy="30" r="4" />
          </g>
          <path
            className="trade-zigzag"
            d="M0 14l10 8 10-8 10 8 10-8v7l-10 8-10-8-10 8-10-8z"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
