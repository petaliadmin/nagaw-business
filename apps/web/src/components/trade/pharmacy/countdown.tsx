import { lotValue, urgencyOf, type LotDto } from '@nagaw/shared';
import { barWidth, boxes, countdown } from '@/lib/pharmacy';
import { tradeMoney } from '../money';

const LOOK = {
  expired: 'bg-danger-ink text-white',
  now: 'bg-danger-ink text-white',
  soon: 'bg-gold text-night',
  ok: 'bg-trade text-white',
};

/** « Compte à rebours »: the shorter the bar, the faster it must be sold. */
export function CountdownBar({
  lot,
  today,
  currency,
}: {
  lot: LotDto;
  today: string;
  currency: string;
}) {
  const urgency = urgencyOf(lot.expiresOn, today);
  const width = barWidth(lot.expiresOn, today);
  const words = countdown(lot.expiresOn, today);
  const inside = width >= 34;
  return (
    <span className="block w-full py-[10px] text-left">
      <span className="flex justify-between gap-[12px] text-[1.0625rem] font-bold">
        <span className="min-w-0 break-words">{lot.product.name}</span>
        <span className="shrink-0 tabular-nums">
          {tradeMoney(lotValue(lot), currency)}
        </span>
      </span>
      <span className="block text-[0.9375rem] text-ink-muted">
        Lot {lot.code}, {boxes(lot.quantity, lot.product.unit)}
        {lot.front && ', mis devant'}
      </span>
      <span className="mt-[6px] flex h-[34px] items-center gap-[8px] rounded-[17px] bg-surface text-[0.9375rem] font-bold">
        <span
          style={{ width: `${Math.max(width, 9)}%` }}
          className={`flex h-full shrink-0 items-center justify-end rounded-[17px] pr-[12px] whitespace-nowrap ${LOOK[urgency]}`}
        >
          {inside && words}
        </span>
        {!inside && (
          <span className={urgency === 'soon' ? '' : 'text-danger-ink'}>
            {words}
          </span>
        )}
      </span>
    </span>
  );
}
