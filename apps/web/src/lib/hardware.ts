import {
  formatQuantity,
  UNITS,
  type ProductDto,
  type Unit,
  type WorksiteMaterial,
  type WorksiteNeed,
} from '@nagaw/shared';

/** Words and lines of a hardware shop (ADR-090). */

/** What the calculator and the quote need of a product. */
export interface WorksiteProduct {
  id: string;
  name: string;
  unit: Unit;
  salePrice: number;
  wholesalePrice: number | null;
  /** Null: its stock is not counted. */
  stock: number | null;
  taxRateBasisPoints: number | null;
}

export const worksiteProduct = (product: ProductDto): WorksiteProduct => ({
  id: product.id,
  name: product.name,
  unit: product.unit,
  salePrice: product.salePrice,
  wholesalePrice: product.wholesalePrice,
  stock: product.trackStock ? product.stockQuantity : null,
  taxRateBasisPoints: product.taxRate?.rateBasisPoints ?? null,
});

const plain = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** The product chosen for a material, or the one of the same name. */
export function productOf(
  material: Pick<WorksiteMaterial, 'productId' | 'label' | 'unit'>,
  products: readonly WorksiteProduct[],
): WorksiteProduct | null {
  return (
    products.find((product) => product.id === material.productId) ??
    products.find(
      (product) =>
        plain(product.name) === plain(material.label) &&
        product.unit === material.unit,
    ) ??
    null
  );
}

export const priceFor = (product: WorksiteProduct, wholesale: boolean) =>
  wholesale && product.wholesalePrice !== null
    ? product.wholesalePrice
    : product.salePrice;

/** « En stock, 14 sacs », « Il en reste 8 sacs »: in words under a need. */
export function stockWords(
  product: WorksiteProduct | null,
  needed: number,
): { text: string; enough: boolean } {
  if (!product) return { text: 'Pas dans vos produits', enough: true };
  if (product.stock === null) return { text: 'Stock non compté', enough: true };
  if (product.stock >= needed)
    return {
      text: `En stock, ${formatQuantity(product.stock, product.unit)}`,
      enough: true,
    };
  return {
    text:
      product.stock > 0
        ? `Il en reste ${formatQuantity(product.stock, product.unit)}, à commander`
        : 'À commander',
    enough: false,
  };
}

/** A line of the quote being written, as typed. */
export interface QuoteDraftLine {
  key: string;
  productId: string | null;
  label: string;
  unit: Unit;
  quantity: string;
  /** Null: the price of the product for this customer. */
  price: string | null;
}

export const quantityText = (value: number) => String(value).replace('.', ',');
export const quantityOf = (value: string) =>
  Number(value.replace(/\s/g, '').replace(',', '.')) || 0;

/** The needs of one more wall, added to what is already on the quote. */
export function addNeeds(
  lines: readonly QuoteDraftLine[],
  needs: readonly WorksiteNeed[],
  products: readonly WorksiteProduct[],
): QuoteDraftLine[] {
  const result = [...lines];
  for (const { material, quantity } of needs) {
    const product = productOf(material, products);
    // A product counted otherwise keeps the words of the recipe.
    const known = product && product.unit === material.unit ? product : null;
    const key = known?.id ?? `libre:${material.label}`;
    const index = result.findIndex((line) => line.key === key);
    if (index >= 0) {
      const line = result[index]!;
      result[index] = {
        ...line,
        quantity: quantityText(
          Math.round((quantityOf(line.quantity) + quantity) * 1000) / 1000,
        ),
      };
    } else
      result.push({
        key,
        productId: known?.id ?? null,
        label: known?.name ?? material.label,
        unit: material.unit,
        quantity: quantityText(quantity),
        price: known ? null : '',
      });
  }
  return result;
}

/** « 300 sur 525 »; the unit is said by the name. */
export const loadedWords = (loaded: number, ordered: number) =>
  `${quantityText(loaded)} sur ${quantityText(ordered)}`;

/** « Sable, m³ »: a piece needs no unit. */
export const goodsWords = (label: string, unit: Unit) =>
  unit === 'piece' || label.toLowerCase().includes(UNITS[unit].label)
    ? label
    : `${label}, ${UNITS[unit].label}`;
