import {
  FABRIC_COLORS,
  type FittingInput,
  type OrderDto,
  type OrderLineDto,
} from '@nagaw/shared';
import { formatCalendarDate } from '@/lib/format';
import { orderPerson } from '@/lib/orders';

/** Words of the workshop (ADR-087): days, outfits, messages. */

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** « Aujourd’hui », « Demain », « Jeudi », then the date. */
export function dayWord(day: string, today: string): string {
  const away = daysBetween(today, day);
  if (away === 0) return 'Aujourd’hui';
  if (away === 1) return 'Demain';
  if (away === -1) return 'Hier';
  if (away > 1 && away < 7) {
    const name = new Intl.DateTimeFormat('fr', {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(new Date(day));
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return new Intl.DateTimeFormat('fr', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(day));
}

/** « 1 jour », « 3 jours »: how late an order is. */
export function lateWords(dueOn: string, today: string): string {
  const days = daysBetween(dueOn, today);
  return `${days} jour${days > 1 ? 's' : ''}`;
}

/** « 16 h », « 16 h 30 ». */
export function hourWords(time: string): string {
  const [hours, minutes] = time.split(':');
  return `${Number(hours)} h${minutes === '00' ? '' : ` ${minutes}`}`;
}

/** « jeudi à 16 h », in a sentence. */
export function fittingWords(fitting: FittingInput, today: string): string {
  const word = dayWord(fitting.on, today);
  const day = /^\d/.test(word) ? `le ${word}` : word.toLowerCase();
  return fitting.time ? `${day} à ${hourWords(fitting.time)}` : day;
}

/** « Bazin bleu, 5 m »: the fabric of an outfit; '' when unknown. */
export function fabricWords(line: OrderLineDto, detailed = false): string {
  const { fabric } = line;
  if (!fabric) return '';
  const name = [fabric.name, FABRIC_COLORS[fabric.color].toLowerCase()]
    .filter(Boolean)
    .join(' ');
  if (!detailed) return name;
  return [
    name.charAt(0).toUpperCase() + name.slice(1),
    fabric.meters !== null && `${String(fabric.meters).replace('.', ',')} m`,
    fabric.fromCustomer
      ? 'fourni par le client'
      : fabric.taken
        ? 'sorti du stock'
        : 'de l’atelier',
  ]
    .filter(Boolean)
    .join(', ');
}

/** « Grand boubou, bazin bleu », and how many others there are. */
export function outfitWords(order: Pick<OrderDto, 'lines'>): string {
  const [first] = order.lines;
  if (!first) return '';
  const others = order.lines.length - 1;
  return [
    [first.label, fabricWords(first)].filter(Boolean).join(', '),
    others > 0 && `et ${others} autre${others > 1 ? 's' : ''}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * What to tell the customer now, ready to send on WhatsApp: the outfit is
 * ready, the fitting, or when it will be. Amounts as on documents.
 */
export function workshopMessage(
  order: OrderDto,
  shopName: string,
  money: (value: number) => string,
  today: string,
  /** The customer's own page (ADR-088). */
  trackingUrl: string | null = null,
): string {
  const outfit = order.lines[0]?.label ?? 'tenue';
  const what =
    order.step === 'ready'
      ? `votre commande « ${outfit} » est prête. Vous pouvez venir la chercher.`
      : order.fitting && order.fitting.on >= today
        ? `l’essayage de « ${outfit} » est prévu ${fittingWords(order.fitting, today)}.`
        : order.late
          ? `« ${outfit} » demande un peu plus de temps. Nous vous donnons vite le nouveau jour.`
          : `« ${outfit} » est prévu pour le ${formatCalendarDate(order.dueOn)}.`;
  return [
    `Bonjour ${orderPerson(order).name}, ici ${shopName} : ${what}`,
    order.remaining > 0
      ? `Reste à payer : ${money(order.remaining)}.`
      : 'Tout est payé.',
    trackingUrl && `Suivez votre tenue : ${trackingUrl}`,
    'Merci !',
  ]
    .filter(Boolean)
    .join(' ');
}
