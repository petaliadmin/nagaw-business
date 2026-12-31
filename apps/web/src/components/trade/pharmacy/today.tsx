import type { PharmacyDto } from '@nagaw/shared';
import Link from 'next/link';
import { formatCalendarDate } from '@/lib/format';
import { tradeMoney } from '../money';
import { TradeNote, TradeRow, TradeTag } from '../parts';

/** What cannot wait in a pharmacy: the dates, then the pharmacist. */
export function PharmacyToday({
  pharmacy,
  currency,
}: {
  pharmacy: PharmacyDto;
  currency: string;
}) {
  const { soon, expired, prescriptions } = pharmacy;
  const toVerify = prescriptions?.toVerify.slice(0, soon.lots > 0 ? 1 : 2);
  return (
    <>
      {expired > 0 && (
        <Link href="/espace/peremption" prefetch={false}>
          <TradeNote tone="danger" icon="warn">
            {expired > 1
              ? `${expired} lots sont périmés : retirez-les du rayon.`
              : 'Un lot est périmé : retirez-le du rayon.'}
          </TradeNote>
        </Link>
      )}
      {(soon.lots > 0 || Boolean(toVerify?.length)) && (
        <ul aria-label="À faire aujourd’hui">
          {soon.until && (
            <li>
              <Link
                href="/espace/peremption"
                prefetch={false}
                className="block"
              >
                <TradeRow
                  title={
                    soon.lots > 1
                      ? `${soon.lots} lots à vendre vite`
                      : 'Un lot à vendre vite'
                  }
                  detail={`${soon.lots > 1 ? 'Ils périment' : 'Il périme'} avant le ${formatCalendarDate(soon.until)}`}
                >
                  {tradeMoney(soon.value, currency)}
                </TradeRow>
              </Link>
            </li>
          )}
          {toVerify?.map((item) => (
            <li key={item.id}>
              <Link
                href={`/espace/ordonnances/${item.id}`}
                prefetch={false}
                className="block"
              >
                <TradeRow
                  title={`Ordonnance de ${item.patient.name}`}
                  detail="Attend le pharmacien"
                >
                  <TradeTag tone="warning">À vérifier</TradeTag>
                </TradeRow>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
