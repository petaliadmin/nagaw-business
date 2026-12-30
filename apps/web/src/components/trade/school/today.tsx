import type { SchoolDto } from '@nagaw/shared';
import Link from 'next/link';
import { TradeNote, TradeRow, TradeTag } from '../parts';
import { FamilyRow } from './family-rows';

/** What cannot wait in a school: two families, one registration. */
export function SchoolToday({
  school,
  currency,
}: {
  school: SchoolDto;
  currency: string;
}) {
  const [pending] = school.pending;
  const owing = school.owing.slice(0, pending ? 1 : 2);
  if (school.classes.length === 0)
    return (
      <Link href="/espace/classes">
        <TradeNote tone="neutral" icon="book">
          Commencez par vos classes et leur mensualité.
        </TradeNote>
      </Link>
    );
  if (!pending && owing.length === 0) return null;
  return (
    <ul aria-label="À faire aujourd’hui">
      {owing.map((family) => (
        <FamilyRow
          key={family.customerId}
          family={family}
          currency={currency}
          month={school.month}
        />
      ))}
      {pending && (
        <li>
          <Link href="/espace/inscriptions" prefetch={false} className="block">
            <TradeRow
              title={`${pending.firstName} ${pending.lastName}`}
              detail={`Inscription en ${pending.class.name}`}
            >
              <TradeTag tone="warning">À valider</TradeTag>
            </TradeRow>
          </Link>
        </li>
      )}
    </ul>
  );
}
