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
          <path
            className="trade-bricks"
            d="M0 3h18v14H0zM22 3h18v14H22zM0 23h7v14H0zM11 23h18v14H11zM33 23h7v14h-7z"
          />
          <path
            className="trade-bars"
            d="M6 34V24h6v10zM17 34V15h6v19zM28 34V6h6v28z"
          />
          <path
            className="trade-crosses"
            d="M16 8h8v8h8v8h-8v8h-8v-8H8v-8h8z"
          />
          <path className="trade-squares" d="M6 6h12v12H6zM22 22h12v12H22z" />
          <path
            className="trade-waves"
            d="M-3 20a13 13 0 0 1 26 0h-6a7 7 0 0 0-14 0zM17 20a13 13 0 0 0 26 0h-6a7 7 0 0 1-14 0z"
          />
          <path
            className="trade-stars"
            d="M20 6c1.5 9 5 12.5 14 14-9 1.5-12.5 5-14 14-1.5-9-5-12.5-14-14 9-1.5 12.5-5 14-14z"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
