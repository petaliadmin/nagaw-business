import type { OrderDto } from '@nagaw/shared';
import Link from 'next/link';
import { orderPerson } from '@/lib/orders';
import { hourWords, lateWords } from '@/lib/workshop';
import { tradeMoney } from '../money';
import { TradeRow, TradeTag } from '../parts';

/** What cannot wait in the workshop today: three lines at most. */
export function WorkshopToday({
  orders,
  today,
  currency,
}: {
  orders: OrderDto[];
  today: string;
  currency: string;
}) {
  const sewing = orders.filter((o) => o.step !== null && o.step !== 'ready');
  const late = sewing.filter((o) => o.late).slice(0, 1);
  const fittings = sewing
    .filter((o) => o.fitting?.on === today && !late.includes(o))
    .sort((a, b) =>
      (a.fitting!.time ?? '').localeCompare(b.fitting!.time ?? ''),
    )
    .slice(0, 1);
  const ready = orders.filter((o) => o.step === 'ready').slice(0, 1);
  if (late.length + fittings.length + ready.length === 0) return null;
  const row = (
    order: OrderDto,
    title: string,
    detail: string,
    end: React.ReactNode,
  ) => (
    <li key={order.id}>
      <Link
        href={`/espace/commandes/${order.id}`}
        prefetch={false}
        className="block"
      >
        <TradeRow title={title} detail={detail}>
          {end}
        </TradeRow>
      </Link>
    </li>
  );
  const outfit = (order: OrderDto) => order.lines[0]?.label ?? '';
  return (
    <ul aria-label="À faire aujourd’hui">
      {fittings.map((order) =>
        row(
          order,
          `${orderPerson(order).name}, essayage`,
          outfit(order),
          order.fitting?.time ? (
            hourWords(order.fitting.time)
          ) : (
            <TradeTag tone="warning">Aujourd’hui</TradeTag>
          ),
        ),
      )}
      {late.map((order) =>
        row(
          order,
          orderPerson(order).name,
          `${outfit(order)}, en retard`,
          <TradeTag tone="danger">{lateWords(order.dueOn, today)}</TradeTag>,
        ),
      )}
      {ready.map((order) =>
        row(
          order,
          orderPerson(order).name,
          [
            outfit(order),
            order.remaining > 0
              ? `reste ${tradeMoney(order.remaining, currency)}`
              : 'tout est payé',
          ].join(', '),
          <TradeTag tone="success">Prête</TradeTag>,
        ),
      )}
    </ul>
  );
}
