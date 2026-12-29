import { formatImei } from '@nagaw/shared';
import { barsOf } from '@/lib/catalog/barcode-bars';

/** The number as on the box: a real Code 128, any reader takes it. */
export function ImeiCard({ imei }: { imei: string }) {
  const { modules } = barsOf(imei);
  return (
    <div className="on-night flex flex-col items-center gap-[12px] rounded-[18px] bg-night px-[14px] py-[24px] text-white">
      <svg
        aria-hidden
        viewBox={`-10 0 ${modules.length + 20} 40`}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        className="h-[58px] w-full max-w-[230px] bg-white py-[5px]"
      >
        {[...modules.matchAll(/1+/g)].map((bar) => (
          <rect
            key={bar.index}
            x={bar.index}
            width={bar[0].length}
            height="40"
            fill="#121212"
          />
        ))}
      </svg>
      <p className="text-[1.0625rem] font-bold tabular-nums">
        IMEI {formatImei(imei)}
      </p>
    </div>
  );
}
