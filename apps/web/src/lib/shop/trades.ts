import type { ShopTrade } from '@nagaw/shared';

/** The trades as the shop reads them (ADR-085). */
export const TRADE_NAMES: Record<ShopTrade, string> = {
  commerce: 'Commerce',
  couture: 'Couture',
  beaute: 'Beauté',
  quincaillerie: 'Quincaillerie',
  telephonie: 'Téléphonie',
  restaurant: 'Restaurant',
  ecole: 'École',
  pharmacie: 'Pharmacie',
};
