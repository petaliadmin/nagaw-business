import localFont from 'next/font/local';

/**
 * Figtree again (see marketing/site-font.ts), without preloading: the frame
 * of the application is the same file for every shop, and one without a
 * trade must not download a face it never shows (weight budget, Phase 17).
 */
const figtree = localFont({
  src: '../../assets/fonts/figtree-latin.woff2',
  weight: '300 900',
  variable: '--font-figtree',
  display: 'swap',
  preload: false,
});

/** Black and gold without a trade: the account pages (ADR-083). */
export const siteClass = `site ${figtree.variable}`;

/** Classes of a screen of a trade, with `data-metier` beside them. */
export const tradeClass = `metier ${figtree.variable}`;
