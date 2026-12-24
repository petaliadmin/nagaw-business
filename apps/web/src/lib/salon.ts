import {
  DEFAULT_DURATION,
  durationText,
  freeSlots,
  hoursText,
  minutesOf,
  timeOf,
  type OrderDto,
  type ProductDto,
  type StaffDto,
} from '@nagaw/shared';
import { orderPerson } from '@/lib/orders';

/** Words and days of a salon (ADR-089). */

export function addDays(day: string, n: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}

/** The Monday of the week of a day. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

/** « Mardi 26 janvier ». */
export function longDay(day: string): string {
  const words = new Intl.DateTimeFormat('fr', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(day));
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** « 11 h à 14 h ». */
export function slotWords(start: string, minutes: number): string {
  return `${hoursText(start)} à ${hoursText(timeOf(minutesOf(start) + minutes))}`;
}

/** « Tresses et soin », « Coupe, coloration et soin ». */
export function servicesWords(order: Pick<OrderDto, 'lines'>): string {
  const names = order.lines
    .filter((line) => line.service !== false)
    .map((line) => line.label);
  const all = names.length > 0 ? names : order.lines.map((line) => line.label);
  if (all.length < 2) return all[0] ?? '';
  return `${all.slice(0, -1).join(', ')} et ${all.at(-1)!.toLowerCase()}`;
}

/** The appointment, ready to send on WhatsApp. */
export function appointmentMessage(
  order: OrderDto,
  shopName: string,
  money: (value: number) => string,
): string {
  return [
    `Bonjour ${orderPerson(order).name}, ici ${shopName}.`,
    `Votre rendez-vous (${servicesWords(order)}) est noté ${longDay(order.dueOn).toLowerCase()}${order.dueTime ? ` à ${hoursText(order.dueTime)}` : ''}${order.staff ? ` avec ${order.staff.name}` : ''}.`,
    order.durationMinutes
      ? `Comptez ${durationText(order.durationMinutes)}.`
      : '',
    order.paid > 0
      ? `Avance reçue : ${money(order.paid)}, reste ${money(order.remaining)}.`
      : '',
    'Pour changer, répondez à ce message. À bientôt !',
  ]
    .filter(Boolean)
    .join(' ');
}

/** « Revenez nous voir »: nothing is booked, it is only a proposal. */
export function comeBackMessage(
  name: string,
  shopName: string,
  slot: { on: string; time: string | null; staff: string | null } | null,
): string {
  return slot
    ? `Bonjour ${name}, ici ${shopName}. Pour votre prochain passage, je vous propose ${longDay(slot.on).toLowerCase()}${slot.time ? ` à ${hoursText(slot.time)}` : ''}${slot.staff ? ` avec ${slot.staff}` : ''}. Est-ce que cela vous convient ?`
    : `Bonjour ${name}, ici ${shopName}. Cela fait quelque temps que nous ne vous avons pas vue. Quel jour vous arrange pour votre prochain passage ?`;
}

/** The hour of the shop, « 14:05 ». */
export function nowIn(timeZone: string): string {
  return new Intl.DateTimeFormat('fr', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date());
}

/** « 1 heure », « 3 heures », « 1 h 30 »: a free time. */
export function freeText(minutes: number): string {
  return minutes % 60 === 0
    ? `${minutes / 60} heure${minutes > 60 ? 's' : ''}`
    : durationText(minutes);
}

export interface AgendaCard {
  order: OrderDto;
  start: number;
  minutes: number;
  /** Side by side when two people share a column. */
  lane: number;
}
export interface AgendaColumn {
  /** Null: nobody was chosen. */
  staffId: string | null;
  name: string;
  lanes: number;
  cards: AgendaCard[];
  free: { start: number; minutes: number }[];
}

/**
 * A day of the salon, one column per person. Free times are only offered
 * from `freeFrom`, in minutes; null: the day is over.
 */
export function layDay(
  orders: readonly OrderDto[],
  staff: readonly StaffDto[],
  hours: { opensAt: string; closesAt: string },
  freeFrom: number | null,
): { from: number; to: number; columns: AgendaColumn[] } {
  const cards = orders
    .filter((order) => order.salonStep !== null && order.dueTime)
    .map((order) => ({
      order,
      start: minutesOf(order.dueTime!),
      minutes: order.durationMinutes ?? DEFAULT_DURATION,
    }))
    .sort((a, b) => a.start - b.start);
  const opens = minutesOf(hours.opensAt);
  const closes = minutesOf(hours.closesAt);
  const known = new Set(staff.map((person) => person.id));
  const columns = [
    ...staff.filter(
      (person) =>
        person.status === 'active' ||
        cards.some((card) => card.order.staff?.id === person.id),
    ),
    null,
  ].flatMap((person): AgendaColumn[] => {
    const mine = cards.filter((card) =>
      person
        ? card.order.staff?.id === person.id
        : !card.order.staff || !known.has(card.order.staff.id),
    );
    // The column of nobody shows only when it is needed.
    if (!person && mine.length === 0 && staff.length > 0) return [];
    const ends: number[] = [];
    const laid = mine.map((card) => {
      let lane = ends.findIndex((end) => end <= card.start);
      if (lane < 0) lane = ends.length;
      ends[lane] = card.start + card.minutes;
      return { ...card, lane };
    });
    return [
      {
        staffId: person?.id ?? null,
        name: person?.name ?? 'Sans coiffeuse',
        lanes: Math.max(1, ends.length),
        cards: laid,
        free:
          freeFrom === null || (person && person.status !== 'active')
            ? []
            : freeSlots(mine, Math.max(opens, freeFrom), closes),
      },
    ];
  });
  return {
    from:
      Math.floor(Math.min(opens, ...cards.map((card) => card.start)) / 60) * 60,
    to:
      Math.ceil(
        Math.max(closes, ...cards.map((card) => card.start + card.minutes)) /
          60,
      ) * 60,
    columns,
  };
}

/** Who is being served, otherwise the next one of the day. */
export function currentAppointment(
  orders: readonly OrderDto[],
  now: string,
): OrderDto | null {
  const day = orders
    .filter((order) => order.dueTime)
    .sort((a, b) => a.dueTime!.localeCompare(b.dueTime!));
  return (
    day.find((order) => order.salonStep === 'serving') ??
    day.find((order) => order.salonStep === 'arrived') ??
    day.find(
      (order) => order.salonStep === 'planned' && order.dueTime! >= now,
    ) ??
    day.find((order) => order.salonStep === 'planned') ??
    null
  );
}

/** What a form needs of a service or a product sold. */
export const salonOffer = ({
  id,
  kind,
  name,
  salePrice,
  openPrice,
  durationMinutes,
}: ProductDto) => ({ id, kind, name, salePrice, openPrice, durationMinutes });
