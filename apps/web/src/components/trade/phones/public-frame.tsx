import type { ReactNode } from 'react';
import { tradeClass } from '../trade-class';
import { TradePattern } from '../trade-pattern';

/** The two pages a customer opens, without an account (ADR-091). */
export function PublicFrame({ children }: { children: ReactNode }) {
  return (
    <div data-metier="telephonie" className={`${tradeClass} min-h-dvh`}>
      {children}
    </div>
  );
}

export function PublicShopBar({ shopName }: { shopName: string }) {
  return (
    <header className="bg-night text-white">
      <p className="metier-title mx-auto max-w-xl truncate px-[16px] py-[18px] text-[1.5rem]">
        {shopName}
      </p>
      <div className="relative h-[14px] overflow-hidden bg-trade">
        <TradePattern
          scale={0.35}
          color="rgb(255 255 255 / 0.4)"
          className="inset-0 size-full"
        />
      </div>
    </header>
  );
}

export function PublicDown({ what }: { what: string }) {
  return (
    <main className="mx-auto max-w-xl p-6 text-center">
      <h1 className="metier-title text-[1.5rem]">
        {what} momentanément indisponible
      </h1>
      <p className="text-ink-muted">Réessayez dans un instant.</p>
    </main>
  );
}
