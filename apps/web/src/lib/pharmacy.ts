import {
  daysUntil,
  formatQuantity,
  lotValue,
  type LotDto,
  type RestockDto,
  type Unit,
} from '@nagaw/shared';
import { formatCalendarDate } from './format';

/** Boxes are counted by the piece: here a piece is a box. */
export function boxes(quantity: number, unit: Unit): string {
  return unit === 'piece'
    ? `${quantity.toLocaleString('fr')} ${quantity >= 2 ? 'boîtes' : 'boîte'}`
    : formatQuantity(quantity, unit);
}

/** The three horizons of the page « Péremption ». */
export const HORIZONS = { 30: '30 jours', 90: '90 jours', 180: '6 mois' };
export const horizonOf = (raw: unknown, usual: number): number =>
  Object.keys(HORIZONS).includes(String(raw)) ? Number(raw) : usual;

/** « 24 jours », « demain », « aujourd’hui », « périmé ». */
export function countdown(expiresOn: string, today: string): string {
  const days = daysUntil(expiresOn, today);
  if (days < 0) return 'Périmé';
  if (days === 0) return 'Aujourd’hui';
  return `${days} ${days > 1 ? 'jours' : 'jour'}`;
}

/** The shorter the bar, the faster it must be sold; full from six months. */
export const barWidth = (expiresOn: string, today: string): number =>
  Math.min(100, Math.max(0, (daysUntil(expiresOn, today) / 180) * 100));

export function splitLots(lots: LotDto[], today: string, within: number) {
  const left = (lot: LotDto) => daysUntil(lot.expiresOn, today);
  const soon = lots.filter((lot) => left(lot) >= 0 && left(lot) <= within);
  return {
    expired: lots.filter((lot) => left(lot) < 0),
    soon,
    value: soon.reduce((sum, lot) => sum + lotValue(lot), 0),
  };
}

/** Asks the supplier to take a lot back. */
export const returnMessage = (lot: LotDto, shop: string): string =>
  `Bonjour, pouvez-vous reprendre ce lot ? ${lot.product.name}, lot ${lot.code}, ${boxes(lot.quantity, lot.product.unit)}, périme le ${formatCalendarDate(lot.expiresOn)}. Merci. ${shop}`;

/** Medicines to order, by supplier; those of nobody last. */
export function bySupplier(items: RestockDto[]) {
  const groups = new Map<
    string,
    { supplier: RestockDto['supplier']; items: RestockDto[] }
  >();
  for (const item of items) {
    const key = item.supplier?.id ?? '';
    const group = groups.get(key) ?? { supplier: item.supplier, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) => Number(a.supplier === null) - Number(b.supplier === null),
  );
}

export const orderMessage = (items: RestockDto[], shop: string): string =>
  [
    'Bonjour, je voudrais commander :',
    ...items.map(
      (item) =>
        `- ${item.name} (reste ${boxes(item.stockQuantity, item.unit)})`,
    ),
    'Pouvez-vous me donner vos prix et vos quantités ? Merci.',
    shop,
  ].join('\n');
