'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { TradeIcon } from './trade-icon';
import { TradePattern } from './trade-pattern';

const CORNER = 'flex size-[48px] shrink-0 items-center justify-center';

/** A place to go: a link, or an action when leaving asks first (caisse). */
type Way = { href: string } | { onClick: () => void };

function Corner({
  way,
  label,
  children,
}: {
  way: Way;
  label: string;
  children: ReactNode;
}) {
  return 'href' in way ? (
    <Link href={way.href} aria-label={label} className={CORNER}>
      {children}
    </Link>
  ) : (
    <button
      type="button"
      onClick={way.onClick}
      aria-label={label}
      className={CORNER}
    >
      {children}
    </button>
  );
}

/** Top of every page of a trade on a phone: back, its name, all the tools. */
export function TradeBar({
  title,
  back,
  tools,
  heading = false,
  className = 'md:hidden',
}: {
  title: string;
  back: Way;
  tools: Way;
  /** The page has no title of its own: this one is it. */
  heading?: boolean;
  className?: string;
}) {
  const Title = heading ? 'h1' : 'p';
  return (
    <header
      className={`on-night sticky top-0 z-30 shrink-0 bg-night pt-[env(safe-area-inset-top)] text-white print:hidden ${className}`}
    >
      <div className="flex h-[62px] items-center px-[6px] text-gold">
        <Corner way={back} label="Retour">
          <TradeIcon name="back" size={26} stroke={2.8} />
        </Corner>
        <Title className="metier-title min-w-0 flex-1 truncate text-[1.5rem] text-white">
          {title}
        </Title>
        <Corner way={tools} label="Tous les outils">
          <TradeIcon name="apps" size={26} />
        </Corner>
      </div>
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

/** Top of every page of a trade on a computer. */
export function TradeDesktopBar({
  shopName,
  links,
  current,
  onNavigate,
  search,
  className = 'hidden md:flex',
}: {
  shopName: string;
  links: { href: string; label: string }[];
  current: string | null;
  /** Leaving asks first (caisse): called instead of following a link. */
  onNavigate?: (href: string) => void;
  search: ReactNode;
  className?: string;
}) {
  const go = (href: string) =>
    onNavigate
      ? {
          onClick: (event: { preventDefault: () => void }) => {
            event.preventDefault();
            onNavigate(href);
          },
        }
      : {};
  return (
    <header
      className={`on-night sticky top-0 z-30 shrink-0 flex-wrap items-center gap-x-[26px] gap-y-[8px] border-b-[10px] border-trade bg-night py-[8px] pr-[24px] pl-[14px] text-white print:hidden ${className}`}
    >
      <Link
        href="/espace"
        aria-label="Tous les outils"
        className={CORNER}
        {...go('/espace')}
      >
        <TradeIcon name="apps" size={24} />
      </Link>
      <span className="metier-title max-w-72 truncate text-[1.6875rem]">
        {shopName}
      </span>
      <nav
        aria-label="Navigation principale"
        className="flex flex-1 flex-wrap gap-[4px] text-[1.0625rem] font-bold"
      >
        {links.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            prefetch={href === '/caisse' ? false : undefined}
            aria-current={href === current ? 'page' : undefined}
            className={`flex h-[44px] items-center rounded-[18px] px-[14px] ${
              href === current
                ? 'shadow-[inset_0_0_0_2px_white]'
                : 'hover:bg-white/15'
            }`}
            {...go(href)}
          >
            {label}
          </Link>
        ))}
      </nav>
      {search}
    </header>
  );
}

export const DESKTOP_SEARCH =
  'flex h-[44px] w-[260px] items-center gap-[9px] rounded-[18px] bg-white px-[12px] text-night focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-gold';
