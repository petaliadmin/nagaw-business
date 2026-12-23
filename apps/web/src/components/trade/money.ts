import { formatAmount } from '@nagaw/shared';

/**
 * « 8 600 F », as the screens of a trade write francs (ADR-085). Documents
 * and tickets keep « F CFA »; another currency keeps its own sign.
 */
export function tradeMoney(minor: number, currency: string): string {
  return formatAmount(minor, currency)
    .replace(/\u202f/g, '\u00a0')
    .replace(/F\u00a0CFA$/, 'F');
}
