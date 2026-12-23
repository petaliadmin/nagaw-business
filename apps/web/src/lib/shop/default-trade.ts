import { OPEN_TRADES, type ShopTrade } from '@nagaw/shared';

/**
 * The trade a shop is shown with until its owner chooses one: `DEFAULT_TRADE`
 * on the trial site of the new version (ADR-086), so that it opens on the new
 * screens. Unset elsewhere: a shop without a trade keeps the common screens.
 * Display only: nothing is written to the shop.
 */
export function defaultTrade(): ShopTrade | null {
  const wanted = process.env.DEFAULT_TRADE;
  return OPEN_TRADES.find((trade) => trade === wanted) ?? null;
}
