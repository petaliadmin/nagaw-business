import { barsOf } from '@/lib/catalog/barcode-bars';

/** White margin each side, in modules: readers need it to find the code. */
const QUIET_ZONE = 10;
const BAR_HEIGHT = 50;
const TEXT_HEIGHT = 14;

/**
 * A code drawn as bars, sharp at any print size (ADR-078). The text under
 * the bars is for people; readers only see the bars. Drawn black on white
 * whatever the theme: a reader needs that contrast.
 */
export function BarcodeSvg({
  code,
  className = '',
}: {
  code: string;
  className?: string;
}) {
  const { modules, text } = barsOf(code);
  const width = modules.length + QUIET_ZONE * 2;
  const rects: { x: number; w: number }[] = [];
  for (let i = 0; i < modules.length; i += 1) {
    if (modules[i] !== '1') continue;
    const last = rects.at(-1);
    if (last && last.x + last.w === QUIET_ZONE + i) last.w += 1;
    else rects.push({ x: QUIET_ZONE + i, w: 1 });
  }
  return (
    <svg
      role="img"
      aria-label={`Code-barres ${text}`}
      viewBox={`0 0 ${width} ${BAR_HEIGHT + TEXT_HEIGHT}`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={width} height={BAR_HEIGHT + TEXT_HEIGHT} fill="#fff" />
      {rects.map((r) => (
        <rect
          key={r.x}
          x={r.x}
          y={0}
          width={r.w}
          height={BAR_HEIGHT}
          fill="#000"
        />
      ))}
      <text
        x={width / 2}
        y={BAR_HEIGHT + TEXT_HEIGHT - 2}
        textAnchor="middle"
        fontSize={11}
        fontFamily="ui-monospace, monospace"
        fill="#000"
      >
        {text}
      </text>
    </svg>
  );
}
