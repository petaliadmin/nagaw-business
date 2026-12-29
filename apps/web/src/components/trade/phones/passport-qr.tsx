import { encode } from 'uqr';

/** The QR of a passport, drawn here: no outside service sees the link. */
export function PassportQr({ url }: { url: string }) {
  const { data, size } = encode(url, { border: 1, ecc: 'M' });
  return (
    <svg
      role="img"
      aria-label="QR du passeport"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="size-[134px] shrink-0 rounded-[14px] bg-white"
    >
      <path
        fill="#121212"
        d={data
          .flatMap((row, y) =>
            row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')),
          )
          .join('')}
      />
    </svg>
  );
}
