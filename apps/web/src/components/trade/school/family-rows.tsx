import { monthName, type FamilySummaryDto } from '@nagaw/shared';
import Link from 'next/link';
import { childrenCount, sayNames, shortDay } from '@/lib/school';
import { tradeMoney } from '../money';
import { TradeRow, TradeTag } from '../parts';

export function FamilyTag({ family }: { family: FamilySummaryDto }) {
  if (family.state === 'late')
    return <TradeTag tone="danger">En retard</TradeTag>;
  if (family.state === 'planned')
    return (
      <TradeTag tone="neutral">Le {shortDay(family.promise!.dueOn)}</TradeTag>
    );
  if (family.state === 'due')
    return <TradeTag tone="warning">À payer</TradeTag>;
  return <TradeTag tone="success">À jour</TradeTag>;
}

/** « Famille Ndiaye »: its children, what it owes. */
export function FamilyRow({
  family,
  currency,
  href = `/espace/familles/${family.customerId}`,
  month,
}: {
  family: FamilySummaryDto;
  currency: string;
  href?: string;
  /** On the home page: how many children, for which month. */
  month?: string;
}) {
  return (
    <li>
      <Link href={href} prefetch={false} className="block">
        <TradeRow
          title={family.name}
          detail={
            month
              ? `${childrenCount(family.children.length)}, ${monthName(month)}`
              : sayNames(
                  family.children.map(
                    (child) => `${child.firstName} (${child.className})`,
                  ),
                )
          }
        >
          <span className="flex flex-col items-end gap-[3px]">
            {family.due > 0 && tradeMoney(family.due, currency)}
            <FamilyTag family={family} />
          </span>
        </TradeRow>
      </Link>
    </li>
  );
}
