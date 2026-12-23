import { formatAmount, type ShopTrade } from '@nagaw/shared';
import { tradeMoney } from './money';

/** Amounts of a page: short in a trade (ADR-085), « F CFA » otherwise. */
export function shopMoney(shop: {
  trade: ShopTrade | null;
  defaultCurrency: string;
}): (minor: number) => string {
  const write = shop.trade ? tradeMoney : formatAmount;
  return (minor) => write(minor, shop.defaultCurrency);
}
