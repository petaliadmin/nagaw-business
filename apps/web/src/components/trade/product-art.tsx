import type { ProductDto } from '@nagaw/shared';
import type { ReactNode } from 'react';
import { productPhotoUrl } from '@/components/catalog/product-tile';

/**
 * Drawings of what a general shop sells most (ADR-085), in a 100 × 100 box,
 * found by the name of the product: « Riz 5 kg », « Huile 1 L ».
 */
const DRAWINGS: { words: RegExp; drawing: ReactNode }[] = [
  {
    words: /\b(?:riz)\b/,
    drawing: (
      <>
        <path
          d="M26 20c-3-6 1-12 6-10 6 3 9 3 14 0 4-2 8-2 12 0 5 3 8 3 13 0 6-2 9 4 6 10-2 4-4 6-4 9 9 16 15 32 11 50-2 9-8 14-18 14H34c-10 0-16-5-18-14-4-18 2-34 11-50 0-3 0-5-1-9z"
          fill="#FFFFFF"
        />
        <path
          d="M27 29h46"
          stroke="#121212"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M50 82V48"
          stroke="#0447D8"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M50 60c-12 0-15-6-15-13 9 0 15 4 15 13zM50 60c12 0 15-6 15-13-9 0-15 4-15 13zM50 76c-12 0-15-6-15-13 9 0 15 4 15 13zM50 76c12 0 15-6 15-13-9 0-15 4-15 13z"
          fill="#F4B315"
        />
      </>
    ),
  },
  {
    // A roll of fabric (ADR-087), in the colour of the trade.
    words:
      /\b(?:tissus?|bazins?|wax|pagnes?|dentelles?|coton|soie|lin|voiles?|brode|satin)\b/,
    drawing: (
      <>
        <path
          d="M16 26h54a14 14 0 0 1 0 28H30v30H16z"
          fill="var(--trade, #C6347F)"
        />
        <circle cx="70" cy="40" r="14" fill="#FFFFFF" />
        <circle cx="70" cy="40" r="5" fill="#F4B315" />
        <path
          d="M16 62h14M16 73h14M24 34h26"
          stroke="#F4B315"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </>
    ),
  },
  {
    words: /\b(?:huile)\b/,
    drawing: (
      <>
        <path d="M42 6h16v16H42z" fill="#121212" />
        <path
          d="M40 22h20c2 10 14 14 14 28v36a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V50c0-14 12-18 14-28z"
          fill="#F4B315"
        />
        <path d="M26 54h48v24H26z" fill="#FFFFFF" />
      </>
    ),
  },
  {
    words: /\b(?:savons?|savonnettes?)\b/,
    drawing: (
      <>
        <rect x="10" y="34" width="80" height="44" rx="16" fill="#2FC29F" />
        <rect x="24" y="46" width="52" height="20" rx="8" fill="#FFFFFF" />
        <circle cx="28" cy="20" r="8" fill="#BFE6FF" />
        <circle cx="48" cy="14" r="5" fill="#BFE6FF" />
      </>
    ),
  },
  {
    // A bottle of the pharmacy (ADR-094), in the colour of the trade.
    words: /\b(?:sirop|serum|solution|gouttes|collyre|lotion)\b/,
    drawing: (
      <>
        <path d="M38 6h24v16H38z" fill="#F4B315" />
        <path
          d="M40 22h20c0 8 14 10 14 24v42a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V46c0-14 14-16 14-24z"
          fill="#FFFFFF"
        />
        <path d="M26 50h48v32H26z" fill="var(--trade, #195634)" />
        <path d="M46 56h8v6h6v8h-6v6h-8v-6h-6v-8h6z" fill="#FFFFFF" />
      </>
    ),
  },
  {
    // A box of tablets.
    words:
      /\b(?:\d+ ?mg|comprimes?|gelules?|paracetamol|amoxicilline|vitamines?|pansements?|compresses?|sels de rehydratation)\b/,
    drawing: (
      <>
        <path d="M10 28h80v52H10z" fill="#FFFFFF" />
        <path d="M10 28h22v52H10z" fill="var(--trade, #195634)" />
        <path d="M17 48h4v-4h6v4h4v6h-4v4h-6v-4h-4z" fill="#FFFFFF" />
        <path
          d="M42 44h36M42 54h24"
          stroke="#121212"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path d="M42 64h36v7H42z" fill="#F4B315" />
      </>
    ),
  },
  {
    words: /\b(?:lait)\b/,
    drawing: (
      <>
        <path d="M22 16h56v72H22z" fill="#FFFFFF" />
        <path d="M18 10h64v12H18zM18 82h64v10H18z" fill="#121212" />
        <path d="M22 38h56v28H22z" fill="#C6347F" />
      </>
    ),
  },
  {
    words: /\b(?:sucre)\b/,
    drawing: (
      <>
        <path d="M22 14h56v78H22z" fill="#FFFFFF" />
        <path d="M22 14h56v26H22z" fill="#A00501" />
        <path
          d="M36 56h13v13H36zM52 56h13v13H52zM44 72h13v13H44z"
          fill="#E1E1E1"
        />
      </>
    ),
  },
  {
    words: /\b(?:eau)\b/,
    drawing: (
      <>
        <path d="M42 4h16v12H42z" fill="#0447D8" />
        <path
          d="M38 16h24c0 10 8 12 8 22v48a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8V38c0-10 8-12 8-22z"
          fill="#BFE6FF"
        />
        <path d="M30 48h40v22H30z" fill="#0447D8" />
      </>
    ),
  },
];

/** « Épicé » reads « epice »: accents never hide a word. */
const plain = (name: string) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const drawingFor = (name: string): ReactNode | null =>
  DRAWINGS.find(({ words }) => words.test(plain(name)))?.drawing ?? null;

/** The photo of a product, else its drawing, else a box with its letter. */
export function ProductArt({
  product,
  className = '',
}: {
  product: Pick<ProductDto, 'id' | 'name' | 'photoVersion'>;
  className?: string;
}) {
  const url = productPhotoUrl(product);
  if (url)
    return (
      // Proxied private photo: next/image would need a public loader.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        loading="lazy"
        className={`rounded-[12px] object-cover ${className}`}
      />
    );
  return (
    <svg aria-hidden viewBox="0 0 100 100" className={className}>
      {drawingFor(product.name) ?? (
        <>
          <rect x="16" y="18" width="68" height="68" rx="8" fill="#FFFFFF" />
          <path d="M42 18h16v20H42z" fill="#F4B315" />
          <text
            x="50"
            y="74"
            textAnchor="middle"
            fontSize="34"
            fontWeight="900"
            fill="#121212"
          >
            {product.name.trim().charAt(0).toUpperCase()}
          </text>
        </>
      )}
    </svg>
  );
}
