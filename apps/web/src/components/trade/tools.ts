import {
  roleHasPermission,
  sellsGoods,
  showsSection,
  type Role,
  type ShopDisplay,
  type ShopTrade,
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

/**
 * The tools of Couture (ADR-087), in the order of its mock-up: what is
 * sewn first, then the goods and the money. The till and the credit book
 * are among the others: a workshop is paid on its orders.
 */
export function coutureTools(
  role: Role,
  shop: ShopDisplay,
  counts: { orders?: number; fittings?: number } = {},
): TradeTool[] {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const tools: (TradeTool | false)[] = [
    can('orders.read') && {
      href: '/espace/commandes',
      label: 'Commandes',
      icon: 'list',
      badge: counts.orders,
      badgeLabel: 'en cours',
    },
    can('customers.read') && {
      href: '/espace/mesures',
      label: 'Mesures',
      icon: 'tape',
    },
    can('orders.read') && {
      href: '/espace/commandes?vue=essayages',
      label: 'Essayages',
      icon: 'cal',
      badge: counts.fittings,
      badgeLabel: 'à faire',
    },
    showsSection(shop, 'customers') && {
      href: '/espace/clients',
      label: 'Clients',
      icon: 'people',
    },
    sellsGoods(shop.offer) && {
      href: '/espace/produits',
      label: 'Tissus',
      icon: 'box',
    },
    shop.offer !== 'products' && {
      href: sellsGoods(shop.offer)
        ? '/espace/produits?type=service'
        : '/espace/produits',
      label: 'Modèles',
      icon: 'star',
    },
    can('treasury.read') && {
      href: '/espace/tresorerie',
      label: 'Argent',
      icon: 'cash',
    },
    can('members.read') &&
      showsSection(shop, 'team') && {
        href: '/espace/equipe',
        label: 'Couturiers',
        icon: 'scissors',
      },
    can('stats.read') &&
      showsSection(shop, 'reports') && {
        href: '/espace/statistiques',
        label: 'Rapports',
        icon: 'chart',
      },
  ];
  return tools.filter((tool) => tool !== false);
}

/**
 * The tools of Beauté (ADR-089), in the order of its mock-up: the day
 * first. « Fidélité » stands where the mock-up drew « Forfaits ».
 */
export function beauteTools(
  role: Role,
  shop: ShopDisplay,
  counts: { appointments?: number; recalls?: number } = {},
): TradeTool[] {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const goods = sellsGoods(shop.offer);
  const tools: (TradeTool | false)[] = [
    can('orders.read') && {
      href: '/espace/commandes',
      label: 'Agenda',
      icon: 'cal',
      badge: counts.appointments,
      badgeLabel: 'aujourd’hui',
    },
    shop.offer !== 'products' && {
      href: goods ? '/espace/produits?type=service' : '/espace/produits',
      label: 'Prestations',
      icon: 'scissors',
    },
    can('sales.create') && { href: '/caisse', label: 'Caisse', icon: 'till' },
    showsSection(shop, 'customers') && {
      href: '/espace/clients',
      label: 'Clientes',
      icon: 'people',
    },
    can('customers.read') && {
      href: '/espace/rappels',
      label: 'Rappels',
      icon: 'bell',
      badge: counts.recalls,
      badgeLabel: 'à rappeler',
    },
    goods && {
      href: '/espace/produits',
      label: 'Produits',
      icon: 'box',
    },
    can('customers.read') && {
      href: '/espace/fidelite',
      label: 'Fidélité',
      icon: 'star',
    },
    can('orders.read') && {
      href: '/espace/coiffeuses',
      label: 'Équipe',
      icon: 'clock',
    },
    can('treasury.read') && {
      href: '/espace/tresorerie',
      label: 'Argent',
      icon: 'cash',
    },
  ];
  return tools.filter((tool) => tool !== false);
}

/**
 * The tools of Quincaillerie (ADR-090), in the order of its mock-up. The
 * credit of the customers stands where it drew « Je dois ».
 */
export function hardwareTools(
  role: Role,
  shop: ShopDisplay,
  counts: {
    quotes?: number;
    deliveries?: number;
    stock?: number;
    credit?: number;
  } = {},
): TradeTool[] {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const tools: (TradeTool | false)[] = [
    can('quotes.manage') && {
      href: '/espace/chantiers',
      label: 'Chantiers',
      icon: 'calc',
    },
    can('documents.read') && {
      href: '/espace/factures/devis',
      label: 'Devis',
      icon: 'doc',
      badge: counts.quotes,
      badgeLabel: 'à relancer',
    },
    can('orders.read') && {
      href: '/espace/livraisons',
      label: 'Livraisons',
      icon: 'truck',
      badge: counts.deliveries,
      badgeLabel: 'à faire',
    },
    can('sales.create') && { href: '/caisse', label: 'Caisse', icon: 'till' },
    {
      href: '/espace/produits',
      label: 'Stock',
      icon: 'box',
      badge: counts.stock,
      badgeLabel: 'à racheter',
    },
    { href: '/espace/prix-de-gros', label: 'Prix de gros', icon: 'star' },
    showsSection(shop, 'customers') && {
      href: '/espace/clients',
      label: 'Clients',
      icon: 'people',
    },
    can('customers.read') &&
      showsSection(shop, 'credit') && {
        href: '/espace/clients?doivent=1',
        label: 'Crédit',
        icon: 'book',
        badge: counts.credit,
        badgeLabel: 'à rappeler',
      },
    can('treasury.read') && {
      href: '/espace/tresorerie',
      label: 'Argent',
      icon: 'cash',
    },
  ];
  return tools.filter((tool) => tool !== false);
}

/** The tools of Téléphonie (ADR-091), in the order of its mock-up. */
export function phoneTools(
  role: Role,
  shop: ShopDisplay,
  counts: { repairs?: number; parts?: number } = {},
): TradeTool[] {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const tools: (TradeTool | false)[] = [
    can('sales.create') && { href: '/caisse', label: 'Caisse', icon: 'till' },
    can('orders.read') && {
      href: '/espace/commandes',
      label: 'Réparations',
      icon: 'wrench',
      badge: counts.repairs,
      badgeLabel: 'en cours',
    },
    { href: '/espace/passeports', label: 'Passeports', icon: 'qr' },
    { href: '/espace/telephones', label: 'Téléphones', icon: 'phone' },
    { href: '/espace/produits', label: 'Accessoires', icon: 'box' },
    { href: '/espace/garanties', label: 'Garanties', icon: 'shield' },
    can('orders.read') && {
      href: '/espace/pieces',
      label: 'Pièces',
      icon: 'cart',
      badge: counts.parts,
      badgeLabel: 'à commander',
    },
    showsSection(shop, 'customers') && {
      href: '/espace/clients',
      label: 'Clients',
      icon: 'people',
    },
    can('treasury.read') && {
      href: '/espace/tresorerie',
      label: 'Argent',
      icon: 'cash',
    },
  ];
  return tools.filter((tool) => tool !== false);
}

/** The tools of Restaurant, in the order of its mock-up (ADR-092). */
export function restaurantTools(
  role: Role,
  shop: ShopDisplay,
  counts: { tables?: number; kitchen?: number; away?: number } = {},
): TradeTool[] {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const tools: (TradeTool | false)[] = [
    can('orders.read') && {
      href: '/espace/salle',
      label: 'Salle',
      icon: 'table',
      badge: counts.tables,
      badgeLabel: 'occupées',
    },
    can('orders.read') && {
      href: '/espace/commandes',
      label: 'Commandes',
      icon: 'list',
    },
    can('orders.read') && {
      href: '/espace/cuisine',
      label: 'Cuisine',
      icon: 'pot',
      badge: counts.kitchen,
      badgeLabel: 'à préparer',
    },
    can('orders.read') && {
      href: '/espace/salle?vue=livraison',
      label: 'Livraisons',
      icon: 'truck',
      badge: counts.away,
      badgeLabel: 'en cours',
    },
    { href: '/espace/carte', label: 'Menu du jour', icon: 'book' },
    { href: '/espace/produits', label: 'Ingrédients', icon: 'box' },
    { href: '/espace/carte/couts', label: 'Coût des plats', icon: 'calc' },
    can('members.read') &&
      showsSection(shop, 'team') && {
        href: '/espace/equipe',
        label: 'Équipe',
        icon: 'people',
      },
    can('treasury.read') && {
      href: '/espace/tresorerie',
      label: 'Argent',
      icon: 'cash',
    },
  ];
  return tools.filter((tool) => tool !== false);
}

/** The tools of a pharmacy, in the order of its mock-up (ADR-094). */
export function pharmacyTools(
  role: Role,
  shop: ShopDisplay,
  counts: { prescriptions?: number; lots?: number; claims?: number } = {},
): TradeTool[] {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const serves = can('sales.create');
  const tools: (TradeTool | false)[] = [
    serves && { href: '/caisse', label: 'Vente', icon: 'till' },
    serves && {
      href: '/espace/ordonnances',
      label: 'Ordonnances',
      icon: 'doc',
      badge: counts.prescriptions,
      badgeLabel: 'en cours',
    },
    can('catalog.read') && {
      href: '/espace/peremption',
      label: 'Péremption',
      icon: 'clock',
      badge: counts.lots,
      badgeLabel: 'à vendre vite',
    },
    can('catalog.read') && {
      href: '/espace/produits',
      label: 'Stock',
      icon: 'box',
    },
    can('customers.manage') && {
      href: '/espace/assurances',
      label: 'Assurances',
      icon: 'shield',
      badge: counts.claims,
      badgeLabel: 'à payer',
    },
    can('catalog.read') && {
      href: '/espace/reassort',
      label: 'Commandes',
      icon: 'truck',
    },
    can('customers.read') && {
      href: '/espace/clients',
      label: 'Patients',
      icon: 'people',
    },
    can('treasury.read') && {
      href: '/espace/tresorerie',
      label: 'Argent',
      icon: 'cash',
    },
    can('stats.read') && {
      href: '/espace/statistiques',
      label: 'Rapports',
      icon: 'chart',
    },
  ];
  return tools.filter((tool) => tool !== false);
}

/** The tools of a school, in the order of its mock-up (ADR-093). */
export function schoolTools(
  role: Role,
  shop: ShopDisplay,
  counts: { lateFamilies?: number; pending?: number } = {},
): TradeTool[] {
  const can = (permission: Parameters<typeof roleHasPermission>[1]) =>
    roleHasPermission(role, permission);
  const reads = can('customers.read');
  const tools: (TradeTool | false)[] = [
    reads && { href: '/espace/familles', label: 'Élèves', icon: 'people' },
    reads && { href: '/espace/classes', label: 'Classes', icon: 'book' },
    reads && {
      href: '/espace/familles?vue=retard',
      label: 'Mensualités',
      icon: 'cal',
      badge: counts.lateFamilies,
      badgeLabel: 'en retard',
    },
    reads &&
      can('sales.create') && {
        href: '/espace/familles?vue=encaisser',
        label: 'Encaisser',
        icon: 'till',
      },
    { href: '/espace/ventes', label: 'Reçus', icon: 'receipt' },
    reads && {
      href: '/espace/inscriptions',
      label: 'Inscriptions',
      icon: 'doc',
      badge: counts.pending,
      badgeLabel: 'à valider',
    },
    reads && { href: '/espace/messages', label: 'Messages', icon: 'send' },
    can('members.read') &&
      showsSection(shop, 'team') && {
        href: '/espace/equipe',
        label: 'Personnel',
        icon: 'clock',
      },
    can('treasury.read') && {
      href: '/espace/tresorerie',
      label: 'Argent',
      icon: 'cash',
    },
  ];
  return tools.filter((tool) => tool !== false);
}

/** Every tool of a shop: those of every day, then the others. */
export function toolsOf(
  trade: ShopTrade,
  role: Role,
  shop: ShopDisplay,
  counts: {
    stock?: number;
    credit?: number;
    orders?: number;
    fittings?: number;
    appointments?: number;
    recalls?: number;
    quotes?: number;
    deliveries?: number;
    repairs?: number;
    parts?: number;
    tables?: number;
    kitchen?: number;
    away?: number;
    lateFamilies?: number;
    pending?: number;
    prescriptions?: number;
    lots?: number;
    claims?: number;
  } = {},
): { main: TradeTool[]; more: TradeTool[] } {
  if (
    trade !== 'couture' &&
    trade !== 'beaute' &&
    trade !== 'quincaillerie' &&
    trade !== 'telephonie' &&
    trade !== 'restaurant' &&
    trade !== 'ecole' &&
    trade !== 'pharmacie'
  )
    return {
      main: commerceTools(role, shop, counts),
      more: moreTools(role, shop),
    };
  const main =
    trade === 'beaute'
      ? beauteTools(role, shop, counts)
      : trade === 'quincaillerie'
        ? hardwareTools(role, shop, counts)
        : trade === 'telephonie'
          ? phoneTools(role, shop, counts)
          : trade === 'restaurant'
            ? restaurantTools(role, shop, counts)
            : trade === 'ecole'
              ? schoolTools(role, shop, counts)
              : trade === 'pharmacie'
                ? pharmacyTools(role, shop, counts)
                : coutureTools(role, shop, counts);
  // The team of the salon needs no account; those who have one are here.
  const renamed: Record<string, string> =
    trade === 'beaute' ? { '/espace/equipe': 'Accès' } : {};
  const known = new Set(main.map((tool) => tool.href));
  return {
    main,
    more: [
      ...commerceTools(role, shop, { credit: counts.credit }),
      ...moreTools(role, shop),
    ]
      .filter((tool) => !known.has(tool.href))
      .map((tool) => ({ ...tool, label: renamed[tool.href] ?? tool.label })),
  };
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
const BAR_TOOLS = [
  '/espace/salle',
  '/espace/cuisine',
  '/espace/classes',
  '/espace/familles',
  '/espace/inscriptions',
  '/espace/commandes',
  '/espace/mesures',
  '/espace/telephones',
  '/espace/carte',
  '/caisse',
  '/espace/ventes',
  '/espace/produits',
  '/espace/clients',
  '/espace/tresorerie',
  '/espace/statistiques',
];

/** Those of `tools` that go in the bar. */
export const barTools = (tools: readonly TradeTool[]): TradeTool[] =>
  BAR_TOOLS.flatMap((href) => tools.find((tool) => tool.href === href) ?? []);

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
