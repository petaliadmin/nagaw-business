import { hoursText, type OrderDto } from '@nagaw/shared';
import Link from 'next/link';
import { orderPerson } from '@/lib/orders';
import { servicesWords } from '@/lib/salon';
import { TradeRow, TradeTag } from '../parts';

/** Under the tools of a salon: who comes now, and who to call back. */
export function SalonToday({
  next,
  recalls,
}: {
  next: OrderDto | null;
  recalls: number;
}) {
  if (!next && recalls === 0) return null;
  return (
    <ul aria-label="À faire aujourd’hui">
      {next && (
        <li>
          <Link
            href={`/espace/commandes/${next.id}`}
            prefetch={false}
            className="block"
          >
            <TradeRow
              title={orderPerson(next).name}
              detail={`${servicesWords(next)}${next.staff ? `, avec ${next.staff.name}` : ''}`}
            >
              {next.dueTime && hoursText(next.dueTime)}
            </TradeRow>
          </Link>
        </li>
      )}
      {recalls > 0 && (
        <li>
          <Link href="/espace/rappels" prefetch={false} className="block">
            <TradeRow
              title={`${recalls} cliente${recalls > 1 ? 's' : ''} à rappeler`}
              detail="Leur prochain passage est dépassé"
            >
              <TradeTag tone="neutral">Voir</TradeTag>
            </TradeRow>
          </Link>
        </li>
      )}
    </ul>
  );
}
