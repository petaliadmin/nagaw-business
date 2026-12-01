import {
  canonicalBarcode,
  sellingOptionsOf,
  type ProductDto,
  type SellingOption,
} from '@nagaw/shared';

/** What a scanned code sells: the product and the unit the code names. */
export interface CodeMatch {
  product: ProductDto;
  option: SellingOption;
}

/**
 * The product a code names, read by a reader or the camera (barcode or QR
 * code holding the same text). The product's own code sells its stock
 * unit; a unit's code (« carton de 24 ») sells that unit (ADR-038). Codes
 * are unique in a shop, products and units together. A UPC-A and its
 * EAN-13 (the same digits after a 0) name the same box (ADR-078).
 */
export function findByCode(
  products: readonly ProductDto[],
  raw: string,
): CodeMatch | null {
  const code = canonicalBarcode(raw);
  if (code === '') return null;
  const named = (barcode: string | null) =>
    barcode !== null && canonicalBarcode(barcode) === code;
  for (const product of products) {
    const options = sellingOptionsOf(product);
    if (named(product.barcode)) return { product, option: options[0]! };
    const unit = product.units.find((u) => named(u.barcode));
    if (!unit) continue;
    const option = options.find((o) => o.productUnitId === unit.id);
    if (option) return { product, option };
  }
  return null;
}

/**
 * The camera sees a code several times a second: it counts once while it
 * stays in view, and again only after it has been out of view this long
 * (the next box of the same product).
 */
export const SAME_CODE_PAUSE_MS = 800;

/** The last code seen, and when it was last in view. */
export interface LastSeen {
  code: string;
  seenAt: number;
}

/** Whether a code in view now is a new read, not the same box still there. */
export function isNewRead(
  code: string,
  last: LastSeen | null,
  now: number,
): boolean {
  return !last || last.code !== code || now - last.seenAt >= SAME_CODE_PAUSE_MS;
}
