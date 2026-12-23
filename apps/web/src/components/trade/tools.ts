import {
  roleHasPermission,
  sellsGoods,
  showsSection,
  type Role,
  type ShopDisplay,
} from '@nagaw/shared';
import type { TradeIconName } from './trade-icon';

export interface TradeTool {
  href: string;
  label: string;
  icon: TradeIconName;
  /** How many things wait there: products to buy again, people who owe. */
  badge?: number;
  /** What the badge counts, for those who hear the page. */
  badgeLabel?: string;
}

/**
 * The tools of Commerce, in the order of its mock-up (ADR-085), without
 * those the role may not open or the shop hides (ADR-067): never a tile
 * that leads nowhere.
 */
export function commerceTools(
  role: Role,
  shop: ShopDisplay,
  counts: { stock?: number; credit?: number } = {},
): TradeTool[] {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const shows = (section: Parameters<typeof showsSection>[1]) =>
    showsSection(shop, section);
  const tools: (TradeTool | false)[] = [
    can('sales.create') && { href: '/caisse', label: 'Caisse', icon: 'till' },
    { href: '/espace/ventes', label: 'Ventes', icon: 'list' },
    {
      href: '/espace/produits',
      label: sellsGoods(shop.offer) ? 'Stock' : 'Services',
      icon: 'box',
      badge: counts.stock,
      badgeLabel: 'à racheter',
    },
    shows('customers') && {
      href: '/espace/clients',
      label: 'Clients',
      icon: 'people',
    },
    can('customers.read') &&
      shows('credit') && {
        href: '/espace/clients?doivent=1',
        label: 'Crédit',
        icon: 'book',
        badge: counts.credit,
        badgeLabel: 'à rappeler',
      },
    sellsGoods(shop.offer) &&
      shows('suppliers') && {
        href: '/espace/produits/fournisseurs',
        label: 'Achats',
        icon: 'cart',
      },
    can('treasury.read') && {
      href: '/espace/tresorerie',
      label: 'Argent',
      icon: 'cash',
    },
    can('storefront.manage') && {
      href: '/espace/vitrine',
      label: 'Vitrine',
      icon: 'shop',
    },
    can('stats.read') &&
      shows('reports') && {
        href: '/espace/statistiques',
        label: 'Rapports',
        icon: 'chart',
      },
  ];
  return tools.filter((tool) => tool !== false);
}

/** What is opened less often, under the tools of every day. */
export function moreTools(role: Role, shop: ShopDisplay): TradeTool[] {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const tools: (TradeTool | false)[] = [
    shop.ordersEnabled === true &&
      can('orders.read') && {
        href: '/espace/commandes',
        label: 'Commandes',
        icon: 'cal',
      },
    can('documents.read') &&
      showsSection(shop, 'documents') && {
        href: '/espace/factures',
        label: 'Factures',
        icon: 'doc',
      },
    can('treasury.read') &&
      showsSection(shop, 'expenses') && {
        href: '/espace/tresorerie/depenses',
        label: 'Dépenses',
        icon: 'cash',
      },
    can('members.read') &&
      showsSection(shop, 'team') && {
        href: '/espace/equipe',
        label: 'Équipe',
        icon: 'people',
      },
    can('audit.read') && {
      href: '/espace/journal',
      label: 'Historique',
      icon: 'clock',
    },
    { href: '/espace/notifications', label: 'Alertes', icon: 'bell' },
    { href: '/espace/parametres', label: 'Paramètres', icon: 'gear' },
  ];
  return tools.filter((tool) => tool !== false);
}

/** The links of the computer bar: the tools of every day, as they fit. */
export const BAR_TOOLS = [
  '/caisse',
  '/espace/ventes',
  '/espace/produits',
  '/espace/clients',
  '/espace/tresorerie',
  '/espace/statistiques',
];

/** Name of the page a path belongs to, and the tool to mark for it. */
export function toolFor(
  tools: readonly TradeTool[],
  pathname: string,
): TradeTool | null {
  let best: TradeTool | null = null;
  for (const tool of tools) {
    if (tool.href.includes('?')) continue;
    if (pathname !== tool.href && !pathname.startsWith(`${tool.href}/`))
      continue;
    if (!best || tool.href.length > best.href.length) best = tool;
  }
  return best;
}
