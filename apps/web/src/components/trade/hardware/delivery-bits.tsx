import {
  type DeliveryBoardDto,
  type DeliveryDto,
  type DeliveryOrderDto,
  type Unit,
} from '@nagaw/shared';
import Link from 'next/link';
import { goodsWords, loadedWords, quantityText } from '@/lib/hardware';
import { dayWord } from '@/lib/workshop';
import { TradeRow, TradeTag } from '../parts';

/** « Parpaings 300 sur 525 », as a bar that fills. */
export function LoadBar({
  label,
  unit,
  loaded,
  ordered,
  children,
}: {
  label: string;
  unit: Unit;
  loaded: number;
  ordered: number;
  children: string;
}) {
  return (
    <div className="border-b border-line py-[12px]">
      <div className="flex justify-between gap-[8px] text-[1.0625rem] font-bold">
        <span className="min-w-0 break-words">{goodsWords(label, unit)}</span>
        <span className="shrink-0 tabular-nums">
          {loadedWords(loaded, ordered)}
        </span>
      </div>
      <div
        aria-hidden
        className="mt-[8px] mb-[6px] h-[12px] overflow-hidden rounded-[6px] bg-surface"
      >
        <div
          className="h-full rounded-[6px] bg-trade-link"
          style={{ width: `${Math.min(100, (loaded / ordered) * 100)}%` }}
        />
      </div>
      <span className="text-[0.9375rem] text-ink-muted">{children}</span>
    </div>
  );
}

const placeOf = (order: DeliveryOrderDto) =>
  [order.subject || order.number, order.deliveryAddress]
    .filter(Boolean)
    .join(', ');

/** « 300 parpaings, 10 sacs »: enough to know the truck. */
export const loadWords = (delivery: Pick<DeliveryDto, 'lines'>) =>
  delivery.lines
    .map((line) => `${quantityText(line.quantity)} ${line.label.toLowerCase()}`)
    .join(', ');

function DeliveryRow({
  delivery,
  today,
  late = false,
}: {
  delivery: DeliveryBoardDto['recent'][number];
  today: string;
  late?: boolean;
}) {
  const { order } = delivery;
  return (
    <li>
      <Link
        href={`/espace/livraisons/${delivery.id}`}
        prefetch={false}
        className="block"
      >
        <TradeRow
          title={order.customer?.name || order.number}
          detail={
            <>
              {placeOf(order)}
              <br />
              {loadWords(delivery)}
            </>
          }
        >
          <span className="flex flex-col items-end gap-[3px]">
            {dayWord(delivery.plannedOn, today)}
            {delivery.status === 'delivered' ? (
              <TradeTag tone="success">Livré</TradeTag>
            ) : (
              late && <TradeTag tone="danger">En retard</TradeTag>
            )}
          </span>
        </TradeRow>
      </Link>
    </li>
  );
}

/** « Livraisons »: what leaves, what nobody planned, what was done. */
export function DeliveryBoard({
  board,
  today,
}: {
  board: DeliveryBoardDto;
  today: string;
}) {
  const title = 'text-[1.0625rem] font-bold';
  return (
    <>
      <section aria-labelledby="prevues">
        <h2 id="prevues" className={title}>
          Prévues
        </h2>
        {board.planned.length === 0 ? (
          <p className="py-[8px]">Aucune livraison prévue.</p>
        ) : (
          <ul>
            {board.planned.map((delivery) => (
              <DeliveryRow
                key={delivery.id}
                delivery={delivery}
                today={today}
                late={delivery.late}
              />
            ))}
          </ul>
        )}
      </section>
      {board.toPlan.length > 0 && (
        <section aria-labelledby="a-prevoir">
          <h2 id="a-prevoir" className={title}>
            À prévoir
          </h2>
          <ul>
            {board.toPlan.map(({ order, dueOn, left }) => (
              <li key={order.id}>
                <Link
                  href={`/espace/commandes/${order.id}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={order.customer?.name || order.number}
                    detail={placeOf(order)}
                  >
                    <span className="flex flex-col items-end gap-[3px]">
                      {dayWord(dueOn, today)}
                      <TradeTag tone="warning">
                        {left} article{left > 1 ? 's' : ''}
                      </TradeTag>
                    </span>
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {board.recent.length > 0 && (
        <section aria-labelledby="faites">
          <h2 id="faites" className={title}>
            Dernières livraisons
          </h2>
          <ul>
            {board.recent.map((delivery) => (
              <DeliveryRow
                key={delivery.id}
                delivery={delivery}
                today={today}
              />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
