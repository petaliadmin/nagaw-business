import type { CustomerDetailDto } from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SaveContactButton } from '@/components/contacts/contact-actions';
import { formatDateTime } from '@/lib/format';
import { PAYMENT_LABELS, ticketNumber } from '@/lib/sales/labels';
import { tradeMoney } from '../money';
import { BigAmount, ChipLink, HexInitials, TradeNote } from '../parts';

const PILL =
  'flex h-[44px] shrink-0 items-center rounded-[22px] border-2 border-ink px-[12px] text-[1rem] font-bold whitespace-nowrap';

/** One customer of a trade (ADR-085): the credit book of this person. */
export function CustomerPage({
  customer: c,
  currency,
  timeZone,
  countryCode,
  canDocument,
  links = [],
  reminder,
  edit,
  action,
}: {
  customer: CustomerDetailDto;
  currency: string;
  timeZone: string;
  countryCode: string;
  canDocument: boolean;
  /** What the trade keeps on this person: measurements, appointments. */
  links?: { href: string; label: string }[];
  /** The message to send, when money is owed. */
  reminder: ReactNode;
  /** « Modifier le client », folded. */
  edit: ReactNode;
  /** « Il a payé », the gold button. */
  action: ReactNode;
}) {
  const money = (value: number) => tradeMoney(value, currency);
  return (
    <div className="flex w-full max-w-3xl flex-col gap-[14px]">
      <header className="flex items-center gap-[12px]">
        <HexInitials name={c.name} owes={c.balance > 0} />
        <div className="min-w-0">
          <h1 className="metier-title text-[1.75rem] break-words md:text-[2.25rem]">
            {c.name}
          </h1>
          {(c.phone || c.notes) && (
            <p className="text-[1rem] text-ink-muted">
              {[c.phone, c.notes].filter(Boolean).join(', ')}
            </p>
          )}
        </div>
      </header>
      {(c.phone || canDocument || links.length > 0) && (
        <div className="-mx-[16px] flex gap-[6px] overflow-x-auto px-[16px] py-[4px] [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
          {c.phone && (
            <>
              <a href={`tel:${c.phone.replace(/\s/g, '')}`} className={PILL}>
                Appeler<span className="sr-only"> le {c.phone}</span>
              </a>
              <SaveContactButton person={c} countryCode={countryCode} />
            </>
          )}
          {links.map(({ href, label }) => (
            <ChipLink key={href} href={href} chosen={false}>
              {label}
            </ChipLink>
          ))}
          {canDocument && (
            <>
              <ChipLink
                href={`/espace/factures/nouvelle?client=${c.id}`}
                chosen={false}
              >
                <span className="sr-only">Faire une </span>Facture
              </ChipLink>
              <ChipLink
                href={`/espace/factures/devis/nouveau?client=${c.id}`}
                chosen={false}
              >
                <span className="sr-only">Faire un </span>Devis
              </ChipLink>
            </>
          )}
        </div>
      )}

      {c.balance > 0 ? (
        <section aria-labelledby="balance-title">
          <h2
            id="balance-title"
            className="text-[1rem] leading-[1.25] font-semibold"
          >
            Vous doit
          </h2>
          <BigAmount>{money(c.balance)}</BigAmount>
          {c.creditLimit !== null && (
            <p className="text-[1rem] text-ink-muted">
              Crédit maximum : {money(c.creditLimit)}
            </p>
          )}
        </section>
      ) : (
        <TradeNote tone="success" icon="ok">
          Ce client ne vous doit rien.
        </TradeNote>
      )}

      {/* The book: what was taken on the left, what was paid back on the
          right, oldest first, like a conversation (ADR-063). */}
      <section aria-labelledby="activity" className="flex flex-col gap-[10px]">
        <h2 id="activity" className="metier-title mt-[10px] text-[1.5rem]">
          Son carnet
        </h2>
        {c.activity.length === 0 ? (
          <p className="text-[1.0625rem]">
            Ses achats à crédit et ses remboursements apparaîtront ici.
          </p>
        ) : (
          <ol
            aria-label="Historique du client"
            className="flex flex-col gap-[8px]"
          >
            {[...c.activity].reverse().map((entry) => {
              const words = (
                <>
                  <span className="block text-[1.25rem] leading-[1.25] font-bold">
                    {entry.kind === 'credit_sale' ? '' : '−'}
                    {money(entry.amount)}
                  </span>
                  <span className="block text-[1rem]">
                    {entry.kind === 'credit_sale'
                      ? `À crédit, ticket ${ticketNumber(entry.saleNumber ?? 0)}`
                      : `Payé${entry.method ? ` en ${PAYMENT_LABELS[entry.method].toLowerCase()}` : ''}`}
                  </span>
                  <span className="block text-[0.9375rem] text-ink-muted">
                    {formatDateTime(entry.at, timeZone)}
                  </span>
                </>
              );
              return (
                <li
                  key={`${entry.kind}-${entry.id}`}
                  className={`max-w-[85%] min-w-[60%] rounded-[18px] ${
                    entry.kind === 'credit_sale'
                      ? 'self-start rounded-tl-[4px] bg-surface'
                      : 'self-end rounded-tr-[4px] bg-sales-soft'
                  }`}
                >
                  {entry.kind === 'credit_sale' ? (
                    <Link
                      href={`/espace/ventes/${entry.id}`}
                      className="block px-[15px] py-[11px]"
                    >
                      {words}
                    </Link>
                  ) : (
                    <div className="px-[15px] py-[11px]">{words}</div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>
      {reminder}
      {edit}
      {action}
    </div>
  );
}
