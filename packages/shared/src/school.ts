import { z } from 'zod';
import { amountSchema } from './catalog.js';
import { paymentSchema } from './sales.js';

/**
 * Schools (ADR-093): the school year, what a family owes for each month of
 * each child, and how a payment is shared between them.
 */

const uuid = z.uuid('Identifiant invalide');
const name = (max: number, message: string) =>
  z.string().trim().min(1, message).max(max, `${max} caractères au plus`);
const whole = (min: number, max: number, message: string) =>
  z.number({ error: message }).int(message).min(min, message).max(max, message);
/** `2026-12`: a month. */
const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mois invalide');
const daySchema = z.iso.date('Date invalide');
const feeSchema = amountSchema.max(100_000_000, 'Montant trop élevé');

export const SCHOOL_SECTIONS = [
  'nursery',
  'primary',
  'middle',
  'high',
  'other',
] as const;
export type SchoolSection = (typeof SCHOOL_SECTIONS)[number];
export const SECTION_LABELS: Record<SchoolSection, string> = {
  nursery: 'Maternelle',
  primary: 'Primaire',
  middle: 'Collège',
  high: 'Lycée',
  other: 'Autres',
};

// --- The school year --------------------------------------------------------

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;
const SHORT = [
  'Janv.',
  'Févr.',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juil.',
  'Août',
  'Sept.',
  'Oct.',
  'Nov.',
  'Déc.',
] as const;
const indexOf = (month: string) => Number(month.slice(5, 7)) - 1;
/** « décembre ». */
export const monthName = (month: string): string => MONTHS[indexOf(month)]!;
/** « Déc. ». */
export const monthShort = (month: string): string => SHORT[indexOf(month)]!;
/** « de décembre », « d’octobre ». */
export const ofMonth = (month: string): string => {
  const named = monthName(month);
  return /^[aeiou]/.test(named) ? `d’${named}` : `de ${named}`;
};

export const schoolSettingsSchema = z
  .object({
    startMonth: whole(1, 12, 'Choisissez un mois'),
    months: whole(1, 12, 'Entre 1 et 12 mois'),
    dueDay: whole(1, 28, 'Entre le 1 et le 28'),
  })
  .strict();
export type SchoolSettingsInput = z.infer<typeof schoolSettingsSchema>;
export type SchoolSettingsDto = SchoolSettingsInput;
/** Before the school chose: October to June, paid before the 5th. */
export const SCHOOL_DEFAULTS: SchoolSettingsDto = {
  startMonth: 10,
  months: 9,
  dueDay: 5,
};

const addMonths = (month: string, count: number): string => {
  const at = Number(month.slice(0, 4)) * 12 + indexOf(month) + count;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
};

/** The months to pay of the year that starts in `year`. */
export function yearMonths(
  year: number,
  { startMonth, months }: SchoolSettingsDto,
): string[] {
  const first = `${year}-${String(startMonth).padStart(2, '0')}`;
  return Array.from({ length: months }, (_, i) => addMonths(first, i));
}

/** The year that runs; once it is over, the one families register for. */
export function schoolYearOf(day: string, settings: SchoolSettingsDto): number {
  const year = Number(day.slice(0, 4));
  const running = [year - 1, year, year + 1].find(
    (y) => yearMonths(y, settings).at(-1)! >= day.slice(0, 7),
  );
  return running ?? year;
}
/** « 2026-2027 ». */
export const schoolYearLabel = (
  year: number,
  settings: SchoolSettingsDto,
): string => {
  const last = Number(yearMonths(year, settings).at(-1)!.slice(0, 4));
  return last === year ? String(year) : `${year}-${last}`;
};

const lastDayToPay = (month: string, dueDay: number) =>
  `${month}-${String(dueDay).padStart(2, '0')}`;

// --- The fees ---------------------------------------------------------------

/** Paid, late, to pay now, or later. */
export type FeeState = 'paid' | 'late' | 'due' | 'coming';
export interface FeeDto {
  /** Null: the registration. */
  month: string | null;
  amount: number;
  paid: number;
  remaining: number;
  state: FeeState;
}
export interface FeePayment {
  month: string | null;
  amount: number;
  /** What the fee was worth that day. */
  price: number;
  /** The sale was cancelled: it pays nothing any more. */
  cancelled: boolean;
}

/** What a child owes for the year, month after month. */
export function feesOf(
  pupil: {
    monthlyFee: number;
    registrationFee: number;
    firstMonth: string;
    lastMonth: string | null;
    /** The day of the registration. */
    since: string;
  },
  payments: readonly FeePayment[],
  year: number,
  settings: SchoolSettingsDto,
  today: string,
): FeeDto[] {
  const fee = (
    month: string | null,
    price: number,
    begins: string,
    dueOn: string,
  ): FeeDto => {
    const valid = payments.filter(
      (payment) => payment.month === month && !payment.cancelled,
    );
    const paid = valid.reduce((sum, payment) => sum + payment.amount, 0);
    // Paid at the price of that day: a new price does not ask for more.
    const settled = valid.some((payment) => paid >= payment.price);
    const amount = settled ? paid : Math.max(price, paid);
    const remaining = amount - paid;
    return {
      month,
      amount,
      paid,
      remaining,
      state:
        remaining === 0
          ? 'paid'
          : today > dueOn
            ? 'late'
            : today >= begins
              ? 'due'
              : 'coming',
    };
  };
  // Registered after the day: late from tomorrow, not at once.
  const dueOn = (month: string) => {
    const day = lastDayToPay(month, settings.dueDay);
    return pupil.since > day ? pupil.since : day;
  };
  return [
    fee(null, pupil.registrationFee, pupil.since, dueOn(pupil.firstMonth)),
    ...yearMonths(year, settings)
      .filter(
        (month) =>
          month >= pupil.firstMonth &&
          (pupil.lastMonth === null || month <= pupil.lastMonth),
      )
      .map((month) =>
        fee(month, pupil.monthlyFee, `${month}-01`, dueOn(month)),
      ),
  ].filter((f) => f.amount > 0);
}

export const lateOf = (fees: readonly FeeDto[]): number =>
  fees.reduce((sum, f) => sum + (f.state === 'late' ? f.remaining : 0), 0);
/** To pay today: what is late, and the month that runs. */
export const dueOf = (fees: readonly FeeDto[]): number =>
  fees.reduce((sum, f) => sum + (f.state === 'coming' ? 0 : f.remaining), 0);
export const remainingOf = (fees: readonly FeeDto[]): number =>
  fees.reduce((sum, f) => sum + f.remaining, 0);

export interface FeePart {
  enrollmentId: string;
  month: string | null;
  amount: number;
  price: number;
  /** The fee is complete with this part. */
  settled: boolean;
}

/**
 * A payment pays the oldest first: the registrations, then month after
 * month, the children in their order. Null when it is more than the year.
 */
export function shareFees(
  amount: number,
  pupils: readonly { enrollmentId: string; fees: readonly FeeDto[] }[],
): FeePart[] | null {
  const open = pupils
    .flatMap(({ enrollmentId, fees }) =>
      fees
        .filter((fee) => fee.remaining > 0)
        .map((fee) => ({ enrollmentId, fee })),
    )
    // The sort is stable: the children keep their order in a month.
    .sort((a, b) => (a.fee.month ?? '').localeCompare(b.fee.month ?? ''));
  const parts: FeePart[] = [];
  let left = amount;
  for (const { enrollmentId, fee } of open) {
    if (left <= 0) break;
    const part = Math.min(left, fee.remaining);
    parts.push({
      enrollmentId,
      month: fee.month,
      amount: part,
      price: fee.amount,
      settled: part === fee.remaining,
    });
    left -= part;
  }
  return left > 0 ? null : parts;
}

/** « En 2 fois »: the first part, rounded up to `step`. */
export function firstPart(due: number, times: number, step = 500): number {
  return Math.min(due, Math.ceil(due / times / step) * step);
}

/** The months of several children in one line of squares. */
export interface YearSquare {
  month: string;
  amount: number;
  remaining: number;
  state: FeeState;
}
export function yearSquares(
  months: readonly string[],
  pupils: readonly { fees: readonly FeeDto[] }[],
): YearSquare[] {
  const rank: FeeState[] = ['late', 'due', 'coming', 'paid'];
  return months.flatMap((month) => {
    const fees = pupils.flatMap((pupil) =>
      pupil.fees.filter((fee) => fee.month === month),
    );
    if (fees.length === 0) return [];
    return [
      {
        month,
        amount: fees.reduce((sum, fee) => sum + fee.amount, 0),
        remaining: fees.reduce((sum, fee) => sum + fee.remaining, 0),
        state: rank.find((state) => fees.some((fee) => fee.state === state))!,
      },
    ];
  });
}

/** What must be paid to be up to date until the end of this month. */
export const throughMonth = (
  month: string,
  pupils: readonly { fees: readonly FeeDto[] }[],
): number =>
  pupils
    .flatMap((pupil) => pupil.fees)
    .filter((fee) => fee.month === null || fee.month <= month)
    .reduce((sum, fee) => sum + fee.remaining, 0);

// --- The families -----------------------------------------------------------

/** Late, waiting for a day they gave, to pay, or up to date. */
export type FamilyState = 'late' | 'planned' | 'due' | 'ok';
export function familyStateOf(family: {
  late: number;
  due: number;
  promise: { amount: number; dueOn: string } | null;
  today: string;
}): FamilyState {
  if (family.late > 0)
    return family.promise &&
      family.promise.dueOn >= family.today &&
      family.promise.amount >= family.late
      ? 'planned'
      : 'late';
  return family.due > 0 ? 'due' : 'ok';
}

/** « Famille Ndiaye »: the name of the children, else of the parent. */
export function familyName(
  parent: string,
  children: readonly { lastName: string }[],
): string {
  const names = [...new Set(children.map((child) => child.lastName))];
  return `Famille ${names.length > 0 ? names.join(' et ') : parent.trim().split(/\s+/).at(-1)}`;
}

// --- Inputs -----------------------------------------------------------------

export const schoolClassSchema = z
  .object({
    name: name(20, 'Donnez un nom'),
    section: z.enum(SCHOOL_SECTIONS, { error: 'Choisissez un niveau' }),
    monthlyFee: feeSchema,
    registrationFee: feeSchema.default(0),
  })
  .strict();
export type SchoolClassInput = z.infer<typeof schoolClassSchema>;
export const updateSchoolClassSchema = z
  .object({
    name: name(20, 'Donnez un nom').optional(),
    section: z.enum(SCHOOL_SECTIONS).optional(),
    /** For the children who register from now on. */
    monthlyFee: feeSchema.optional(),
    registrationFee: feeSchema.optional(),
    archived: z.literal(true).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à modifier');
export type UpdateSchoolClassInput = z.infer<typeof updateSchoolClassSchema>;

export const enrollSchema = z
  .object({
    clientOperationId: uuid,
    /** A child of an earlier year… */
    studentId: uuid.nullable().default(null),
    /** …or a new one, in this family. */
    customerId: uuid.nullable().default(null),
    firstName: z.string().trim().max(60, '60 caractères au plus').default(''),
    lastName: z.string().trim().max(60, '60 caractères au plus').default(''),
    classId: uuid,
    /** Null: the prices of the class. */
    monthlyFee: feeSchema.nullable().default(null),
    registrationFee: feeSchema.nullable().default(null),
    /** Null: the month that runs, or the first of the year. */
    firstMonth: monthSchema.nullable().default(null),
    /** Kept « À valider »: nothing is asked to the family yet. */
    pending: z.boolean().default(false),
  })
  .strict()
  .refine((e) => e.studentId !== null || e.customerId !== null, {
    path: ['customerId'],
    message: 'Choisissez le parent.',
  })
  .refine((e) => e.studentId !== null || e.firstName !== '', {
    path: ['firstName'],
    message: 'Donnez le prénom',
  })
  .refine((e) => e.studentId !== null || e.lastName !== '', {
    path: ['lastName'],
    message: 'Donnez le nom',
  });
export type EnrollInput = z.infer<typeof enrollSchema>;

export const updateEnrollmentSchema = z
  .object({
    status: z.enum(['active', 'cancelled']).optional(),
    classId: uuid.optional(),
    monthlyFee: feeSchema.optional(),
    firstName: name(60, 'Donnez le prénom').optional(),
    lastName: name(60, 'Donnez le nom').optional(),
    /** The child leaves: nothing is asked after this month. Null: stays. */
    lastMonth: monthSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à modifier');
export type UpdateEnrollmentInput = z.infer<typeof updateEnrollmentSchema>;

export const payFeesSchema = z
  .object({
    clientOperationId: uuid,
    enrollmentIds: z
      .array(uuid)
      .min(1, 'Choisissez un enfant')
      .max(30, '30 enfants au plus'),
    payment: paymentSchema.refine((p) => p.method !== 'credit', {
      path: ['method'],
      message: 'Ce qui reste est déjà compté : encaissez ce qui est donné.',
    }),
    /** The day they said for the rest. */
    restOn: daySchema.nullable().default(null),
  })
  .strict();
export type PayFeesInput = z.infer<typeof payFeesSchema>;

export const rollCallSchema = z
  .object({
    /** Only the absent: everybody else is there. */
    absent: z.array(uuid).max(300),
  })
  .strict();
export type RollCallInput = z.infer<typeof rollCallSchema>;

// --- What the API answers ---------------------------------------------------

export interface SchoolClassDto {
  id: string;
  name: string;
  section: SchoolSection;
  monthlyFee: number;
  registrationFee: number;
  pupils: number;
  /** Among them, those who owe a month that is over its day. */
  late: number;
}

export interface PupilDto {
  enrollmentId: string;
  studentId: string;
  firstName: string;
  lastName: string;
  class: { id: string; name: string };
  status: 'pending' | 'active';
  monthlyFee: number;
  registrationFee: number;
  firstMonth: string;
  lastMonth: string | null;
  parent: { id: string; name: string; phone: string };
  fees: FeeDto[];
  late: number;
  due: number;
}

export interface FamilySummaryDto {
  customerId: string;
  /** « Famille Ndiaye ». */
  name: string;
  parent: { name: string; phone: string };
  children: { firstName: string; className: string }[];
  late: number;
  due: number;
  state: FamilyState;
  promise: { amount: number; dueOn: string } | null;
  /** The last reminder, as a day. */
  remindedOn: string | null;
}

export interface FamilyDto extends FamilySummaryDto {
  pupils: PupilDto[];
  months: string[];
  settings: SchoolSettingsDto;
  /** The day of the school: the squares follow it. */
  today: string;
  /** The last receipts, newest first. */
  receipts: {
    saleId: string;
    number: number;
    amount: number;
    at: string;
    cancelled: boolean;
  }[];
}

export interface SchoolDto {
  settings: SchoolSettingsDto;
  /** « 2026-2027 ». */
  year: string;
  months: string[];
  /** The month asked for now. */
  month: string;
  today: string;
  classes: SchoolClassDto[];
  pupils: number;
  latePupils: number;
  lateFamilies: number;
  /** « À valider ». */
  pending: PupilDto[];
  /** The families who owe the most, three at most. */
  owing: FamilySummaryDto[];
}

export interface RollCallDto {
  day: string;
  absent: string[];
  takenAt: string;
}
export interface SchoolClassPageDto {
  class: SchoolClassDto;
  pupils: PupilDto[];
  /** Null until it is taken. */
  rollCall: RollCallDto | null;
  today: string;
}

/** A child of the last year who is not registered for this one. */
export interface FormerPupilDto {
  studentId: string;
  firstName: string;
  lastName: string;
  className: string;
  parent: { id: string; name: string; phone: string };
}
export interface RegistrationsDto {
  year: string;
  months: string[];
  pending: PupilDto[];
  former: FormerPupilDto[];
}
