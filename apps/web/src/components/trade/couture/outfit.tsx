import type { FabricColor } from '@nagaw/shared';

/** A colour name as it is drawn (ADR-087); always said in words too. */
export const FABRIC_HEX: Record<FabricColor, string> = {
  blue: '#0447d8',
  green: '#195634',
  red: '#a00501',
  purple: '#7a3ca3',
  pink: '#e58fb8',
  sky: '#3197cf',
  gold: '#c99a2e',
  brown: '#8a5a33',
  black: '#2b2b2b',
  white: '#ffffff',
};

/** The outfit in the colour of its fabric: found without reading. */
export function OutfitArt({ color }: { color?: FabricColor }) {
  return (
    <svg
      aria-hidden
      width="50"
      height="60"
      viewBox="0 0 50 60"
      className="shrink-0"
    >
      <path
        d="M17 4h16l13 10-6 11-5-4 7 35H8l7-35-5 4L4 14z"
        // Without a colour: the pink of the trade.
        fill={color ? FABRIC_HEX[color] : 'var(--trade)'}
        stroke={color === 'white' ? '#767676' : 'none'}
        strokeWidth="1.5"
      />
      <path
        d="M19 4c1 7 11 7 12 0M25 10v18"
        fill="none"
        stroke="#F4B315"
        strokeWidth="3"
      />
    </svg>
  );
}
