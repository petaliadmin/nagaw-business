'use client';

import Link from 'next/link';
import { useCallback, useState, type ReactNode } from 'react';
import { TradeIcon } from './trade-icon';
import type { TradeTool } from './tools';

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** One tool: the first of the trade is the black one. */
function Tile({ tool, first }: { tool: TradeTool; first: boolean }) {
  return (
    <Link
      href={tool.href}
      prefetch={tool.href === '/caisse' ? false : undefined}
      className={`relative flex h-[98px] flex-col items-center justify-center gap-[9px] rounded-[18px] text-center text-[0.9375rem] leading-[1.2] font-bold ${
        first
          ? 'bg-night text-white'
          : 'bg-trade-tile text-ink hover:bg-trade-card'
      }`}
    >
      <TradeIcon
        name={tool.icon}
        size={32}
        className={first ? 'text-gold' : 'text-trade-link'}
      />
      {tool.label}
      {!!tool.badge && (
        <span className="absolute top-[7px] right-[7px] h-[24px] min-w-[24px] rounded-[12px] bg-gold px-[6px] text-[0.875rem] leading-[24px] text-night">
          <span className="sr-only">, </span>
          {tool.badge > 99 ? '99+' : tool.badge}
          <span className="sr-only"> {tool.badgeLabel}</span>
        </span>
      )}
    </Link>
  );
}

function Tiles({
  tools,
  label,
  first,
}: {
  tools: TradeTool[];
  label: string;
  /** Address of the first tool of the trade. */
  first?: string;
}) {
  return (
    <nav aria-label={label}>
      <ul className="grid grid-cols-3 gap-[10px] md:grid-cols-5 xl:grid-cols-9">
        {tools.map((tool) => (
          <li key={tool.href}>
            <Tile tool={tool} first={tool.href === first} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The tools of the shop, filtered as one types; « Entrée » looks the words
 * up in the products and the customers too (`/espace?q=`).
 */
export function Launcher({
  tools,
  more,
  initialQuery,
  results,
  children,
}: {
  tools: TradeTool[];
  more: TradeTool[];
  initialQuery: string;
  /** Products and customers found for `initialQuery`. */
  results?: ReactNode;
  /** What waits today, between the tools of every day and the others. */
  children: ReactNode;
}) {
  const [query, setQuery] = useState(initialQuery);
  // On a slow phone one types before the page is ready: keep those letters.
  const keepTyped = useCallback((field: HTMLInputElement | null) => {
    if (field) setQuery(field.value);
  }, []);
  const words = plain(query);
  const found = words
    ? [...tools, ...more].filter((tool) => plain(tool.label).includes(words))
    : null;
  return (
    <>
      <form
        action="/espace"
        role="search"
        className="flex h-[48px] shrink-0 items-center gap-[10px] rounded-[24px] border-2 border-ink px-[16px] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-trade"
      >
        <TradeIcon name="search" size={22} />
        <input
          ref={keepTyped}
          type="search"
          name="q"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          aria-label="Chercher un outil, un produit ou un client"
          placeholder="Chercher un outil, un nom"
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent px-[2px] text-[1rem] outline-none placeholder:text-ink-muted"
        />
      </form>
      {found ? (
        <>
          {found.length > 0 && (
            <Tiles
              tools={found}
              label="Outils trouvés"
              first={tools[0]?.href}
            />
          )}
          {query.trim() === initialQuery ? (
            results
          ) : (
            <Link
              href={`/espace?${new URLSearchParams({ q: query.trim() })}`}
              className="flex min-h-[60px] items-center border-b border-line text-[1.0625rem] font-bold text-trade-link"
            >
              Chercher « {query.trim()} » dans les produits et les clients
            </Link>
          )}
        </>
      ) : (
        <>
          <Tiles tools={tools} label="Outils" first={tools[0]?.href} />
          {children}
          <h2 className="metier-title mt-[10px] text-[1.5rem]">Aussi</h2>
          <Tiles tools={more} label="Autres outils" />
        </>
      )}
    </>
  );
}
