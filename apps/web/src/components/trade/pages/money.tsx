import type { CashAccountDto, TreasuryDto } from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccountIcon } from '@/components/treasury/account-icon';
import { HideAmountsButton } from '@/components/ui/hide-amounts';
import { tradeMoney } from '../money';
import { TradePageTitle } from '../page-title';
import {
  BigAmount,
  PAGE_ACTION,
  PageAction,
  TradeRow,
  TradeStat,
} from '../parts';
import { TradeIcon, type TradeIconName } from '../trade-icon';

function Tool({
  href,
  icon,
  children,
}: {
  href: string;
  icon: TradeIconName;
  children: string;
}) {
  return (
    <li className="flex-1">
      <Link
        href={href}
        className="flex h-[98px] flex-col items-center justify-center gap-[9px] rounded-[18px] bg-trade-tile px-[4px] text-center text-[0.9375rem] leading-[1.2] font-bold hover:bg-trade-card"
      >
        <TradeIcon name={icon} size={32} className="text-trade-link" />
        {children}
      </Link>
    </li>
  );
}

const TITLE = 'metier-title mt-[10px] text-[1.5rem]';

/** « Argent » of a trade (ADR-085): what the shop has, and where it is. */
export function MoneyPage({
  treasury,
  accounts,
  hiddenCount,
  currency,
  canManage,
  readsInvoices,
  children,
}: {
  treasury: TreasuryDto;
  /** The accounts shown: those in use, or all of them. */
  accounts: CashAccountDto[];
  hiddenCount: number;
  currency: string;
  canManage: boolean;
  readsInvoices: boolean;
  /** « Déplacer de l’argent », with its form. */
  children: ReactNode;
}) {
  const money = (value: number) => tradeMoney(value, currency);
  const { today, receivables } = treasury;
  return (
    <div className="flex flex-col gap-[14px]">
      <TradePageTitle>Argent</TradePageTitle>
      <section aria-labelledby="treasury-total">
        <div className="flex items-center justify-between gap-3">
          <h2
            id="treasury-total"
            className="text-[1rem] leading-[1.25] font-semibold"
          >
            Vous avez en tout
          </h2>
          <HideAmountsButton tone="light" />
        </div>
        <div className="montant-prive">
          <BigAmount>{money(treasury.total)}</BigAmount>
        </div>
      </section>
      <dl className="grid grid-cols-2 gap-[8px]">
        <TradeStat
          hideable
          label="Entré aujourd’hui"
          value={money(today.moneyIn)}
        />
        <TradeStat
          hideable
          label="Sorti aujourd’hui"
          value={money(today.moneyOut)}
        />
      </dl>

      <section aria-labelledby="accounts-title">
        <h2 id="accounts-title" className={TITLE}>
          Mes caisses
        </h2>
        <ul
          aria-labelledby="accounts-title"
          className="grid grid-cols-1 gap-x-[32px] md:grid-cols-2"
        >
          {accounts.map((account) => (
            <li key={account.id}>
              <Link href={`/espace/tresorerie/${account.id}`} className="flex">
                <TradeRow
                  lead={<AccountIcon account={account} />}
                  title={account.name}
                >
                  <span
                    className={`montant-prive ${account.balance < 0 ? 'text-danger-ink' : ''}`}
                  >
                    {money(account.balance)}
                  </span>
                </TradeRow>
              </Link>
            </li>
          ))}
        </ul>
        {hiddenCount > 0 && (
          <Link
            href="/espace/tresorerie?toutes=1"
            className="inline-flex min-h-[44px] items-center text-[1rem] font-bold text-trade-link"
          >
            Voir les {hiddenCount} autres caisses (encore vides)
          </Link>
        )}
      </section>

      <nav aria-label="Actions sur l’argent">
        <ul className="flex gap-[10px] md:max-w-xl">
          {canManage && (
            <Tool href="/espace/tresorerie/cloture" icon="calc">
              Clôturer la journée
            </Tool>
          )}
          <Tool href="/espace/tresorerie/depenses" icon="list">
            Dépenses
          </Tool>
          {canManage && (
            <Tool href="/espace/tresorerie?deplacer=1#deplacer" icon="move">
              Déplacer
            </Tool>
          )}
        </ul>
      </nav>

      <section aria-labelledby="receivables">
        <h2 id="receivables" className={TITLE}>
          On vous doit
        </h2>
        <ul className="grid grid-cols-1 gap-x-[32px] md:grid-cols-2">
          <li>
            <Link href="/espace/clients?doivent=1" className="flex">
              <TradeRow title="Crédit des clients">
                <span className="montant-prive">
                  {money(receivables.customers)}
                </span>
              </TradeRow>
            </Link>
          </li>
          {readsInvoices && (
            <li>
              <Link href="/espace/factures" className="flex">
                <TradeRow title="Factures à encaisser">
                  <span className="montant-prive">
                    {money(receivables.invoices)}
                  </span>
                </TradeRow>
              </Link>
            </li>
          )}
        </ul>
      </section>
      {children}
      {canManage && (
        <PageAction>
          <Link
            href="/espace/tresorerie/depenses/nouvelle"
            className={PAGE_ACTION}
          >
            <TradeIcon name="plus" stroke={2.6} />
            Noter une dépense
          </Link>
        </PageAction>
      )}
    </div>
  );
}
