import type { HandsetEventDto } from '@nagaw/shared';
import { eventWords, longDate } from '@/lib/telephony';
import { TradeIcon, type TradeIconName } from '../trade-icon';

const ICONS: Record<HandsetEventDto['kind'], TradeIconName> = {
  sold: 'till',
  taken_back: 'move',
  check: 'ok',
  work: 'wrench',
  repaired: 'wrench',
};

/** « Son histoire »: the same on the counter and behind the QR. */
export function HandsetHistory({
  events,
}: {
  events: readonly HandsetEventDto[];
}) {
  if (events.length === 0)
    return (
      <p className="text-ink-muted">
        Rien encore : le contrôle, la vente et les réparations s’écrivent ici.
      </p>
    );
  return (
    <ul>
      {events.map((event, index) => (
        <li
          key={index}
          className="flex min-h-[60px] items-center gap-[12px] border-b border-line py-[8px]"
        >
          <span className="flex size-[42px] shrink-0 items-center justify-center rounded-[14px] bg-trade-card">
            <TradeIcon name={ICONS[event.kind]} />
          </span>
          <span className="min-w-0">
            <b className="block text-[1.0625rem] leading-[1.25] break-words">
              {eventWords(event)}
            </b>
            <span className="text-[0.9375rem] text-ink-muted">
              {longDate(event.on)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
