import type { ReactNode } from 'react';
import { TradePageTitle } from '../page-title';
import { BigAmount, ChipLink, ChipRow } from '../parts';
import { TradeSearch } from '../search-field';

/** « Clients » of a trade (ADR-085): what is owed first, then who owes it. */
export function CustomersPage({
  owed,
  owingCount,
  q,
  owing,
  empty,
  children,
}: {
  /** What everyone owes, written; null when nobody does or it is unknown. */
  owed: string | null;
  owingCount: number;
  q: string;
  owing: boolean;
  /** No customer to list. */
  empty: boolean;
  /** The list, its pages and the gold button. */
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-[14px]">
      <TradePageTitle>{owing ? 'Crédit' : 'Clients'}</TradePageTitle>
      {owed && (
        <section aria-labelledby="owed-total">
          <h2
            id="owed-total"
            className="text-[1rem] leading-[1.25] font-semibold"
          >
            On vous doit
          </h2>
          <div className="montant-prive">
            <BigAmount>{owed}</BigAmount>
          </div>
          <p className="text-[1rem] text-ink-muted">
            {owingCount} client{owingCount > 1 ? 's' : ''} à rappeler
          </p>
        </section>
      )}
      <TradeSearch
        action="/espace/clients"
        label="Chercher un client par nom ou téléphone"
        placeholder="Nom ou téléphone"
        value={q}
        hidden={{ doivent: owing ? '1' : '' }}
      />
      <ChipRow label="Filtrer les clients">
        <ChipLink href="/espace/clients" chosen={!owing}>
          Tous
        </ChipLink>
        <ChipLink href="/espace/clients?doivent=1" chosen={owing}>
          Ils me doivent
        </ChipLink>
      </ChipRow>
      {empty && (
        <p className="py-[14px] text-[1.0625rem]">
          {q
            ? `Aucun client pour « ${q} ».`
            : owing
              ? 'Personne ne vous doit rien.'
              : 'Aucun client pour le moment.'}
        </p>
      )}
      {children}
    </div>
  );
}
