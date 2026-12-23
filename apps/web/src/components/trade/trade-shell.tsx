'use client';

import type { Role, ShopDisplay, ShopTrade } from '@nagaw/shared';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { InstallDialog } from '@/components/pwa/install-app';
import {
  BackLink,
  hasPageBefore,
  NavigationTrail,
} from '@/components/shell/back-link';
import { parentPath } from '@/components/shell/navigation';
import { BAR_TOOLS, commerceTools, moreTools, toolFor } from './tools';
import { DESKTOP_SEARCH, TradeBar, TradeDesktopBar } from './trade-bar';
import { tradeClass } from './trade-class';
import { TradeIcon } from './trade-icon';

/** Pages that are one form: its button is the gold one. */
const ONE_FORM = /\/(nouveau|nouvelle|modifier|cloture)$/;

/**
 * The frame of a shop that chose its trade (ADR-085). Its home is the
 * launcher, with every tool; each tool is a page with a black bar: back,
 * its name, and the nine dots that lead to the launcher.
 */
export function TradeShell({
  trade,
  shopName,
  role,
  shop,
  notice,
  children,
}: {
  trade: ShopTrade;
  shopName: string;
  role: Role;
  shop: ShopDisplay;
  /** Always in view, on every page (platform access). */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const home = pathname === '/espace';
  const tools = commerceTools(role, shop);
  const tool = toolFor([...tools, ...moreTools(role, shop)], pathname);
  return (
    <div
      data-metier={trade}
      className={`${tradeClass} flex min-h-full flex-1 flex-col`}
    >
      <InstallDialog />
      <NavigationTrail />
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-[18px] focus:bg-canvas focus:px-4 focus:py-3 focus:font-bold"
      >
        Aller au contenu
      </a>
      {!home && (
        <TradeBar
          title={tool?.label ?? shopName}
          back={{
            onClick: () =>
              hasPageBefore()
                ? router.back()
                : router.push(parentPath(pathname) ?? '/espace'),
          }}
          tools={{ href: '/espace' }}
        />
      )}
      <TradeDesktopBar
        shopName={shopName}
        links={BAR_TOOLS.flatMap(
          (href) => tools.find((item) => item.href === href) ?? [],
        )}
        current={tool?.href ?? null}
        search={
          <form action="/espace" role="search" className={DESKTOP_SEARCH}>
            <TradeIcon name="search" size={20} />
            <input
              type="search"
              name="q"
              aria-label="Chercher partout"
              placeholder="Chercher partout"
              autoComplete="off"
              className="min-w-0 flex-1 bg-transparent text-[1rem] outline-none"
            />
          </form>
        }
      />
      <main
        id="contenu"
        className={
          home
            ? 'flex flex-1 flex-col'
            : `mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-[16px] pt-[14px] pb-[calc(2rem+env(safe-area-inset-bottom))] md:p-8 print:p-0 ${
                pathname === tool?.href ? 'metier-tool' : ''
              } ${ONE_FORM.test(pathname) ? 'metier-form' : ''}`
        }
      >
        {!home && <BackLink className="-ml-2 hidden self-start md:flex" />}
        {notice}
        {children}
      </main>
    </div>
  );
}
