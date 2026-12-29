import {
  HANDSET_CONDITIONS,
  isPriced,
  LABOUR_LINE,
  REPAIR_FAULT_KEYS,
  REPAIR_LINES,
  type HandsetDto,
  type HandsetEventDto,
  type InstallmentDto,
  type OrderDto,
  type OrderLineDto,
  type ProductDto,
  type RepairFault,
  type TelephonySettingsDto,
} from '@nagaw/shared';
import { orderPerson } from '@/lib/orders';

/** Words of a phone shop (ADR-091): days, history, messages. */

/** « 22 juin 2027 », whole: a guarantee is read aloud. */
export const longDate = (day: string): string =>
  new Intl.DateTimeFormat('fr', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(day));

const dayAndMonth = (day: string): string =>
  new Intl.DateTimeFormat('fr', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(day));

/** « 22 janvier et 22 février ». */
export const installmentDays = (later: readonly InstallmentDto[]): string =>
  new Intl.ListFormat('fr', { type: 'conjunction' }).format(
    later.map((i) => dayAndMonth(i.dueOn)),
  );

/** « Reconditionné, 4 en stock ». */
export const handsetWords = (handset: HandsetDto): string =>
  `${HANDSET_CONDITIONS[handset.condition]}, ${
    handset.product.stockQuantity > 0
      ? `${handset.product.stockQuantity} en stock`
      : 'stock à zéro'
  }`;

export function eventWords(event: HandsetEventDto): string {
  switch (event.kind) {
    case 'sold':
      return `Vendu par ${event.label}`;
    case 'taken_back':
      return `Repris par ${event.label}`;
    case 'check':
      return event.points === 12
        ? 'Contrôlé, 12 points'
        : `Contrôlé, ${event.points} points sur 12`;
    case 'repaired':
      return `Réparé : ${event.label}`;
    default:
      return event.label;
  }
}

/** What the diagnosis needs of a product of the stock. */
export const repairPart = (product: ProductDto) => ({
  id: product.id,
  name: product.name,
  salePrice: product.salePrice,
  left: product.trackStock ? product.stockQuantity : null,
});

// --- The lines of a repair, as they are typed -------------------------------

export interface RepairLine {
  key: string;
  /** Touched on the phone; null: labour, or a line written by hand. */
  fault: RepairFault | null;
  label: string;
  /** A part of the stock; '': none. */
  productId: string;
  price: string;
}

/** Touched: added at the price of the shop; touched again: removed. */
export function toggleFault(
  lines: readonly RepairLine[],
  fault: RepairFault,
  settings: Pick<TelephonySettingsDto, 'faultPrices' | 'labour'>,
): RepairLine[] {
  if (lines.some((line) => line.fault === fault)) {
    const left = lines.filter((line) => line.fault !== fault);
    // Labour alone is not a repair.
    return left.every((line) => line.label === LABOUR_LINE) ? [] : left;
  }
  const price = settings.faultPrices[fault];
  const added: RepairLine = {
    key: fault,
    fault,
    label: REPAIR_LINES[fault],
    productId: '',
    price: price === undefined ? '' : String(price),
  };
  const labour = lines.filter((line) => line.label === LABOUR_LINE);
  const parts = lines.filter((line) => line.label !== LABOUR_LINE);
  return [
    ...parts,
    added,
    ...(labour.length > 0
      ? labour
      : settings.labour !== null
        ? [
            {
              key: 'labour',
              fault: null,
              label: LABOUR_LINE,
              productId: '',
              price: String(settings.labour),
            },
          ]
        : []),
  ];
}

/** Those of an order, to change them; a price to give is no line yet. */
export function repairLinesOf(lines: readonly OrderLineDto[]): RepairLine[] {
  return lines
    .filter((line) => !line.priceToSet)
    .map((line, index) => {
      const fault =
        REPAIR_FAULT_KEYS.find(
          (key) =>
            // « Écran neuf », or « Écran 64 Go » of the stock.
            line.label === REPAIR_LINES[key] || line.note === REPAIR_LINES[key],
        ) ?? null;
      return {
        key: fault ?? `ligne-${index}`,
        fault,
        label: fault ? REPAIR_LINES[fault] : line.label,
        productId: line.productId ?? '',
        // Under the guarantee the amount is nothing: its worth is kept.
        price: String(line.lineTotal || line.unitPrice * line.quantity),
      };
    });
}

/** What they send to the API; the amounts are read by the action. */
export const repairLinesToSend = (lines: readonly RepairLine[]) =>
  lines.map((line) => ({
    productId: line.productId || null,
    label: line.label,
    // The part keeps its own name; what it repairs is beside it.
    note: line.productId && line.fault ? REPAIR_LINES[line.fault] : '',
    price: line.price,
  }));

// --- Messages ---------------------------------------------------------------

/** What to tell the owner of the phone now, ready for WhatsApp. */
export function repairMessage(
  order: OrderDto,
  shopName: string,
  money: (value: number) => string,
  trackingUrl: string | null,
): string {
  const { repair } = order;
  const device = repair?.device ?? 'votre téléphone';
  const priced = isPriced(order);
  const asks = priced && !repair?.accepted && order.total > 0;
  const what =
    repair?.step === 'ready'
      ? `votre téléphone (${device}) est réparé. Vous pouvez venir le chercher.`
      : asks
        ? `la réparation de votre téléphone (${device}) coûte ${money(order.total)}.`
        : `nous nous occupons de votre téléphone (${device}).`;
  return [
    `Bonjour ${orderPerson(order).name}, ici ${shopName} : ${what}`,
    repair?.step === 'ready' &&
      (order.remaining > 0
        ? `Reste à payer : ${money(order.remaining)}.`
        : 'Il n’y a rien à payer.'),
    trackingUrl &&
      (asks && repair?.step !== 'ready'
        ? `Regardez le prix et acceptez-le ici : ${trackingUrl}`
        : `Suivez la réparation : ${trackingUrl}`),
    'Merci !',
  ]
    .filter(Boolean)
    .join(' ');
}

export const passportMessage = (
  handset: HandsetDto,
  shopName: string,
  url: string,
): string =>
  [
    `${shopName} : voici le passeport de votre ${handset.product.name}.`,
    handset.sale?.warrantyUntil &&
      `Garanti jusqu’au ${longDate(handset.sale.warrantyUntil)}.`,
    `Gardez ce lien : ${url}`,
  ]
    .filter(Boolean)
    .join(' ');

export const installmentMessage = (
  name: string,
  shopName: string,
  amount: string,
  dueOn: string,
): string =>
  `Bonjour ${name}, ici ${shopName} : le versement de ${amount} pour votre téléphone était prévu le ${dayAndMonth(dueOn)}. Quand pouvez-vous passer ? Merci !`;
