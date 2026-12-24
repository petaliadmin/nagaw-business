import { z } from 'zod';

/**
 * Beauty salons (ADR-089): what an appointment adds to an ordinary order
 * (ADR-072) — who serves, how long, the shade, and what comes after.
 */

const uuid = z.uuid('Identifiant invalide');
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide (HH:MM)');

export const durationSchema = z
  .number({ error: 'Combien de temps ?' })
  .int('Durée en minutes')
  .min(5, '5 minutes au moins')
  .max(720, '12 heures au plus');
/** When nobody said how long a service takes. */
export const DEFAULT_DURATION = 60;

export const SALON_STEPS = ['planned', 'arrived', 'serving', 'paid'] as const;
export type SalonStep = (typeof SALON_STEPS)[number];
export const SALON_STEP_LABELS: Record<SalonStep, string> = {
  planned: 'Prévu',
  arrived: 'Arrivée',
  serving: 'En cours',
  paid: 'Payé',
};

/** Where an appointment is; null when cancelled or not accepted yet. */
export function salonStepOf(order: {
  status: string;
  arrivedAt: unknown;
}): SalonStep | null {
  if (order.status === 'received')
    return order.arrivedAt ? 'arrived' : 'planned';
  if (order.status === 'delivered') return 'paid';
  if (order.status === 'cancelled' || order.status === 'to_confirm')
    return null;
  return 'serving';
}

/** « Payé » comes with the payment, never by itself. */
export const salonStepSchema = z
  .object({
    step: z.enum(['planned', 'arrived', 'serving'], {
      error: 'Étape inconnue',
    }),
  })
  .strict();
export type SalonStepInput = z.infer<typeof salonStepSchema>;

/** Move an appointment: another day, another hour, someone else. */
export const appointmentSchema = z
  .object({
    dueOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ)'),
    dueTime: time,
    durationMinutes: durationSchema,
    staffId: uuid.nullable(),
  })
  .strict();
export type AppointmentInput = z.infer<typeof appointmentSchema>;

export const minutesOf = (value: string): number => {
  const [hours, minutes] = value.split(':').map(Number);
  return hours! * 60 + minutes!;
};
export const timeOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** « 16 h », « 16 h 30 ». */
export const hoursText = (value: string): string => {
  const [hours, minutes] = value.split(':');
  return `${Number(hours)} h${minutes === '00' ? '' : ` ${minutes}`}`;
};

/** « 3 h », « 1 h 30 », « 45 min ». */
export const durationText = (minutes: number): string =>
  minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')}` : ''}`;

/** Two appointments that touch (one ends when the other starts) do not. */
export const overlaps = (
  a: { start: number; minutes: number },
  b: { start: number; minutes: number },
): boolean => a.start < b.start + b.minutes && b.start < a.start + a.minutes;

/** What is free between appointments, from `from` to `to`, in minutes. */
export function freeSlots(
  busy: readonly { start: number; minutes: number }[],
  from: number,
  to: number,
  atLeast = 30,
): { start: number; minutes: number }[] {
  const free: { start: number; minutes: number }[] = [];
  let cursor = from;
  for (const slot of [...busy].sort((a, b) => a.start - b.start)) {
    if (slot.start - cursor >= atLeast)
      free.push({ start: cursor, minutes: Math.min(slot.start, to) - cursor });
    cursor = Math.max(cursor, slot.start + slot.minutes);
    if (cursor >= to) return free.filter((s) => s.minutes >= atLeast);
  }
  if (to - cursor >= atLeast)
    free.push({ start: cursor, minutes: to - cursor });
  return free.filter((s) => s.minutes >= atLeast);
}

// ---------------------------------------------------------------------------

const staffFields = {
  name: z
    .string()
    .trim()
    .min(1, 'Donnez un prénom')
    .max(60, '60 caractères au plus'),
  commissionBasisPoints: z
    .number({ error: 'Tapez un pourcentage' })
    .int('Tapez un pourcentage')
    .min(0, 'Entre 0 et 100 %')
    .max(10_000, 'Entre 0 et 100 %'),
};
export const createStaffSchema = z
  .object({ ...staffFields, clientOperationId: uuid })
  .strict();
export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export const updateStaffSchema = z
  .object({
    name: staffFields.name.optional(),
    commissionBasisPoints: staffFields.commissionBasisPoints.optional(),
    status: z.enum(['active', 'archived']).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Aucun champ à modifier');
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export interface StaffDto {
  id: string;
  name: string;
  /** Null for a role that does not read the money of the shop. */
  commissionBasisPoints: number | null;
  status: 'active' | 'archived';
}

/** Share of the services, never more than what they brought. */
export const commissionOf = (services: number, basisPoints: number): number =>
  Math.round((services * basisPoints) / 10_000);

/** What a paid appointment gives to who served, and to the salon. */
export interface AppointmentShareDto {
  name: string;
  basisPoints: number;
  /** The services her share is counted on. */
  services: number;
  commission: number;
  /** The rest: services and goods. */
  salon: number;
}

export interface StaffEarningsDto {
  staff: StaffDto;
  /** Appointments paid in the period, those of cancelled sales left out. */
  appointments: number;
  services: number;
  commission: number;
}

export const salonSettingsSchema = z
  .object({
    opensAt: time.optional(),
    closesAt: time.optional(),
    returnAfterWeeks: z
      .number({ error: 'Combien de semaines ?' })
      .int()
      .min(1, '1 semaine au moins')
      .max(52, '52 semaines au plus')
      .optional(),
    loyaltyVisits: z
      .number({ error: 'Combien de visites ?' })
      .int()
      .min(2, '2 visites au moins')
      .max(50, '50 visites au plus')
      .nullable()
      .optional(),
    loyaltyReward: z
      .string()
      .trim()
      .max(60, '60 caractères au plus')
      .optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Aucun champ à modifier');
export type SalonSettingsInput = z.infer<typeof salonSettingsSchema>;
export interface SalonSettingsDto {
  opensAt: string;
  closesAt: string;
  returnAfterWeeks: number;
  loyaltyVisits: number | null;
  loyaltyReward: string;
}
export const SALON_DEFAULTS: SalonSettingsDto = {
  opensAt: '09:00',
  closesAt: '19:00',
  returnAfterWeeks: 5,
  loyaltyVisits: null,
  loyaltyReward: '',
};

// ---------------------------------------------------------------------------

/** Shades of a colouring: found again at the next visit. */
export const SHADES = {
  black: 'Noir',
  brown: 'Brun',
  chestnut: 'Châtain',
  honey: 'Miel',
  copper: 'Cuivre',
  burgundy: 'Bordeaux',
  blond: 'Blond',
  grey: 'Gris',
} as const;
export type Shade = keyof typeof SHADES;
export const shadeSchema = z.enum(Object.keys(SHADES) as [Shade, ...Shade[]], {
  error: 'Teinte inconnue',
});

/** The visits of a customer: days with a purchase, whatever the page. */
export interface CustomerVisitsDto {
  customer: { id: string; name: string; phone: string };
  visits: number;
  lastVisitOn: string | null;
  /** Usual weeks between two visits; null before the third visit. */
  usualWeeks: number | null;
  /** Weeks to wait before the next one: hers, or the salon's. */
  returnWeeks: number;
  lastShade: { shade: Shade; on: string } | null;
}

/**
 * Stars on the card, and whether this visit is the rewarded one: the tenth
 * star fills the card, the eleventh visit starts another.
 */
export function loyaltyCard(
  visits: number,
  every: number,
): { stars: number; rewarded: boolean; left: number } {
  const stars = visits === 0 ? 0 : ((visits - 1) % every) + 1;
  return { stars, rewarded: stars === every, left: every - stars };
}

/** Whole weeks between first and last visit, shared between the visits. */
export function usualWeeksOf(
  visits: number,
  firstOn: string | null,
  lastOn: string | null,
): number | null {
  if (visits < 3 || !firstOn || !lastOn) return null;
  const days = (Date.parse(lastOn) - Date.parse(firstOn)) / 86_400_000;
  return Math.max(1, Math.round(days / (visits - 1) / 7));
}
