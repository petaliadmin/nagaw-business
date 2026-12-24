import type { WorksiteKind, WorksiteSize } from '@nagaw/shared';

const BRICK = ['#d1a279', '#e0bfa3', '#e0bfa3'];

/** The wall, the slab, the floor or the roof, at its proportions. */
export function WorksiteArt({
  kind,
  size,
}: {
  kind: WorksiteKind;
  size: WorksiteSize;
}) {
  const width = 358;
  // From a low wall to a square: always readable on a phone.
  const height =
    size.length > 0 && size.side > 0
      ? Math.round(
          Math.min(
            170,
            Math.max(60, (width * 0.55 * size.side) / size.length + 60),
          ) / 20,
        ) * 20
      : 80;
  const [w, h] =
    kind === 'tiles' ? [40, 40] : kind === 'roof' ? [24, 200] : [40, 20];
  const blocks = [];
  if (kind !== 'slab')
    for (let row = 0; row * h < height; row += 1)
      for (let col = -1; col * w < width; col += 1) {
        const shift = kind === 'wall' && row % 2 === 1 ? -w / 2 : 0;
        blocks.push(
          <rect
            key={`${row}-${col}`}
            x={col * w + shift + 1}
            y={row * h + 1}
            width={w - 2}
            height={h - 2}
            fill={
              kind === 'roof'
                ? col % 2
                  ? '#a9764a'
                  : '#c99a6c'
                : BRICK[(((row + col) % 3) + 3) % 3]
            }
          />,
        );
      }
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height + 32}`}
      className="w-full shrink-0 md:max-w-[460px]"
    >
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {kind === 'slab' ? (
          <>
            <path
              d={`M40 4h${width - 44}l-36 ${height - 34}H4z`}
              fill="#e0bfa3"
            />
            <path d={`M4 ${height - 30}h${width - 40}v26H4z`} fill="#d1a279" />
          </>
        ) : (
          blocks
        )}
      </svg>
      <path
        d={`M2 ${height + 16}h${width - 4}M2 ${height + 10}v12M${width - 2} ${height + 10}v12`}
        stroke="var(--ink)"
        strokeWidth="3"
        fill="none"
      />
    </svg>
  );
}
