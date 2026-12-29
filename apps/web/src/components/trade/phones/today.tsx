import type { TelephonyTodayDto } from '@nagaw/shared';
import Link from 'next/link';
import { longDate } from '@/lib/telephony';
import { tradeMoney } from '../money';
import { TradeRow, TradeTag } from '../parts';

/** What cannot wait in a phone shop: three lines at most (ADR-091). */
export function PhonesToday({
  today: { ready, parts, dueInstallments },
  currency,
}: {
  today: TelephonyTodayDto;
  currency: string;
}) {
  const [done] = ready;
  const missing = parts.find((part) => part.needed > part.stock);
  const [due] = dueInstallments;
  if (!done && !missing && !due) return null;
  return (
    <ul aria-label="À faire aujourd’hui">
      {done && (
        <li>
          <Link
            href={`/espace/commandes/${done.orderId}`}
            prefetch={false}
            className="block"
          >
            <TradeRow
              title={[done.label, done.customerName].filter(Boolean).join(', ')}
              detail="Réparation finie"
            >
              <TradeTag tone="success">Prévenir</TradeTag>
            </TradeRow>
          </Link>
        </li>
      )}
      {missing && (
        <li>
          <Link href="/espace/pieces" prefetch={false} className="block">
            <TradeRow
              title={`${missing.product.name}, ${missing.stock > 0 ? `reste ${missing.stock}` : 'en rupture'}`}
              detail={
                missing.repairs > 1
                  ? `${missing.repairs} réparations attendent`
                  : 'Une réparation attend'
              }
            >
              <TradeTag tone="warning">Commander</TradeTag>
            </TradeRow>
          </Link>
        </li>
      )}
      {due && (
        <li>
          <Link
            href={`/espace/telephones/${due.handsetId}`}
            prefetch={false}
            className="block"
          >
            <TradeRow
              title={due.customer.name}
              detail={`Versement du ${longDate(due.dueOn)}, ${tradeMoney(due.amount, currency)}`}
            >
              <TradeTag tone="neutral">Rappeler</TradeTag>
            </TradeRow>
          </Link>
        </li>
      )}
    </ul>
  );
}
