import localFont from 'next/font/local';

/**
 * Figtree (OFL, src/assets/fonts/LICENSE-Figtree.txt), the face of the public
 * site only (ADR-083). Its variable goes on the element that has `.site`.
 */
export const figtree = localFont({
  src: '../../assets/fonts/figtree-latin.woff2',
  weight: '300 900',
  variable: '--font-figtree',
  display: 'swap',
});

/** Classes of a public page, or of a part of one. */
export const siteClass = `site ${figtree.variable}`;
