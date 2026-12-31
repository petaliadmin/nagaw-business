import { z } from 'zod';
import { amountSchema, quantitySchema, type Unit } from './catalog.js';
import { MOBILE_MONEY_PROVIDERS } from './sales.js';

/**
 * A pharmacy (ADR-094): the lots and their dates, the prescriptions the
 * pharmacist checks, the share of the insurance.
 */

const uuid = z.uuid('Identifiant invalide');
const isoDate = z
  .string({ error: 'Donnez la date' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Donnez la date')
  .refine((day) => {
    const date = new Date(`${day}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
  }, 'Cette date n’existe pas');
const round3 = (value: number) => Math.round(value * 1000) / 1000;

// ---------------------------------------------------------------------------
// The cabinet
// ---------------------------------------------------------------------------

/** « B2 »: shelf B, second place. `R`: the store room. */
export const STORE_ROOM = 'R';
const placeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^(?:[A-J][1-9]|R)$/, 'Choisissez une case')
  .nullable()
  .default(null);

export const placeLabel = (place: string | null): string =>
  place === null
    ? 'Non rangé'
    : place === STORE_ROOM
      ? 'Réserve'
      : `Étagère ${place}`;

/** Every place of the cabinet, shelf by shelf. */
export const placesOf = (rows: number, columns: number): string[][] =>
  Array.from({ length: rows }, (_, row) =>
    Array.from(
      { length: columns },
      (_, column) => `${String.fromCharCode(65 + row)}${column + 1}`,
    ),
  );

export const pharmacySettingsSchema = z
  .object({
    /** Shelves A, B, C… and places on each. */
    rows: z.number().int().min(1, '1 à 10').max(10, '1 à 10'),
    columns: z.number().int().min(1, '1 à 6').max(6, '1 à 6'),
    /** A lot is « à vendre vite » this many days before its date. */
    alertDays: z.number().int().min(7, '7 à 365').max(365, '7 à 365'),
    /** Who may check a prescription; nobody chosen: the owner. */
    pharmacists: z.array(uuid).max(20, '20 personnes au plus'),
  })
  .strict();
export type PharmacySettingsInput = z.infer<typeof pharmacySettingsSchema>;
export type PharmacySettingsDto = PharmacySettingsInput;
export const PHARMACY_DEFAULTS: PharmacySettingsDto = {
  rows: 5,
  columns: 4,
  alertDays: 90,
  pharmacists: [],
};

// ---------------------------------------------------------------------------
// The lots
// ---------------------------------------------------------------------------

/**
 * What is printed on a box: « 03/2027 », « 03-27 », « 12/03/2027 ». A month
 * alone lasts until its last day. Null: not a date.
 */
export function parseExpiry(typed: string): string | null {
  const parts = typed.trim().split(/[\s/.-]+/);
  if (parts.length < 2 || parts.length > 3) return null;
  if (!parts.every((part) => /^\d{1,4}$/.test(part))) return null;
  const numbers = parts.map(Number);
  const short = parts.at(-1)!.length === 2;
  const year = numbers.at(-1)! + (short ? 2000 : 0);
  const month = numbers.at(-2)!;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = parts.length === 3 ? numbers[0]! : last;
  if (day < 1 || day > last) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Days until a date; 0 on the last day it can be sold. */
export const daysUntil = (day: string, today: string): number =>
  Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  );

export type LotUrgency = 'expired' | 'now' | 'soon' | 'ok';
export function urgencyOf(
  expiresOn: string,
  today: string,
  alertDays: number = PHARMACY_DEFAULTS.alertDays,
): LotUrgency {
  const days = daysUntil(expiresOn, today);
  if (days < 0) return 'expired';
  if (days <= Math.min(30, alertDays)) return 'now';
  return days <= alertDays ? 'soon' : 'ok';
}

export interface LotLevel {
  id: string;
  expiresOn: string;
  quantity: number;
}
export interface LotState {
  lots: LotLevel[];
  /** In stock, in no lot. */
  loose: number;
}
/** What moved on one day: received without a lot, and gone. */
export interface LotDay {
  day: string;
  in: number;
  out: number;
}

/**
 * What is left of each lot (ADR-094). The checkout knows no lot, also
 * offline: what is sold is taken from the lot that expires first, as the
 * pharmacist is told to do; then from what is in no lot; an expired lot is
 * not sold, so it goes last. The total is always the recorded stock.
 */
export function lotsAfter(
  state: LotState,
  days: readonly LotDay[],
  stock: number,
): LotState {
  const lots = [...state.lots]
    .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))
    .map((lot) => ({ ...lot }));
  let { loose } = state;
  const take = (wanted: number, day: string) => {
    let left = wanted;
    const from = (choice: (lot: LotLevel) => boolean) => {
      for (const lot of lots.filter(choice)) {
        const taken = Math.min(lot.quantity, left);
        lot.quantity = round3(lot.quantity - taken);
        left = round3(left - taken);
      }
    };
    from((lot) => lot.expiresOn >= day);
    const taken = Math.min(loose, left);
    loose = round3(loose - taken);
    left = round3(left - taken);
    from((lot) => lot.expiresOn < day);
  };
  for (const { day, in: received, out } of [...days].sort((a, b) =>
    a.day.localeCompare(b.day),
  )) {
    loose = round3(loose + received + Math.max(0, -out));
    take(Math.max(0, out), day);
  }
  // Sold before it was received: the recorded stock has the last word.
  const total = lots.reduce((sum, lot) => sum + lot.quantity, loose);
  const gap = round3(Math.max(0, stock) - total);
  if (gap > 0) loose = round3(loose + gap);
  else if (gap < 0) take(-gap, days.at(-1)?.day ?? '');
  return { lots, loose };
}

const lotCode = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, 'Donnez le numéro du lot')
  .max(30, '30 caractères au plus');

export const receiveLotSchema = z
  .object({
    clientOperationId: uuid,
    code: lotCode,
    expiresOn: isoDate,
    quantity: quantitySchema.positive('La quantité doit être positive'),
    place: placeSchema,
    /** Already counted in the stock: only put in its lot. */
    fromStock: z.boolean().default(false),
    unitCost: amountSchema.nullable().default(null),
    supplierId: uuid.nullable().default(null),
  })
  .strict();
export type ReceiveLotInput = z.infer<typeof receiveLotSchema>;

export const updateLotSchema = z
  .object({
    code: lotCode.optional(),
    expiresOn: isoDate.optional(),
    place: placeSchema.unwrap().optional(),
    /** « Mettre devant »: said at each sale. */
    front: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à modifier');
export type UpdateLotInput = z.infer<typeof updateLotSchema>;

export const countLotSchema = z
  .object({ quantity: quantitySchema.min(0, 'Le compte est au moins 0') })
  .strict();
export type CountLotInput = z.infer<typeof countLotSchema>;

export const WITHDRAW_REASONS = ['expired', 'returned', 'damaged'] as const;
export type WithdrawReason = (typeof WITHDRAW_REASONS)[number];
export const WITHDRAW_LABELS: Record<WithdrawReason, string> = {
  expired: 'Périmé, à détruire',
  returned: 'Rendu au fournisseur',
  damaged: 'Abîmé',
};
export const withdrawLotSchema = z
  .object({
    clientOperationId: uuid,
    quantity: quantitySchema.positive('La quantité doit être positive'),
    reason: z.enum(WITHDRAW_REASONS, { error: 'Dites pourquoi' }),
  })
  .strict();
export type WithdrawLotInput = z.infer<typeof withdrawLotSchema>;

export interface LotDto {
  id: string;
  code: string;
  expiresOn: string;
  place: string | null;
  front: boolean;
  quantity: number;
  product: { id: string; name: string; unit: Unit; salePrice: number };
  supplier: { id: string; name: string; phone: string } | null;
}
/** What the checkout keeps on the phone. */
export type SaleLotDto = Omit<LotDto, 'product' | 'supplier'> & {
  productId: string;
};
export const toSaleLot = ({
  product,
  supplier: _supplier,
  ...lot
}: LotDto): SaleLotDto => ({ ...lot, productId: product.id });

export interface ProductLotsDto {
  product: {
    id: string;
    name: string;
    unit: Unit;
    salePrice: number;
    stockQuantity: number;
    trackStock: boolean;
  };
  lots: LotDto[];
  loose: number;
  settings: PharmacySettingsDto;
  /** Lots at each place of the cabinet. */
  places: Record<string, number>;
  today: string;
}

/** What a lot is worth on the shelf. */
export const lotValue = (lot: LotDto): number =>
  Math.round(lot.quantity * lot.product.salePrice);

/** The first lot to take: never an expired one. */
export function lotToTake<T extends { expiresOn: string; quantity: number }>(
  lots: readonly T[],
  today: string,
): T | null {
  return (
    lots
      .filter((lot) => lot.quantity > 0 && lot.expiresOn >= today)
      .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))[0] ?? null
  );
}

/** A medicine to order again, and who sold it last. */
export interface RestockDto {
  productId: string;
  name: string;
  unit: Unit;
  stockQuantity: number;
  threshold: number;
  supplier: { id: string; name: string; phone: string } | null;
}

// ---------------------------------------------------------------------------
// The prescriptions
// ---------------------------------------------------------------------------

/** « 14 400 F, 80 % »; the patient pays the rest, to the franc. */
export function insuranceShare(
  total: number,
  percent: number,
): { insurance: number; patient: number } {
  const insurance = Math.round((total * percent) / 100);
  return { insurance, patient: total - insurance };
}

const percent = z
  .number({ error: 'Donnez la part, de 0 à 100' })
  .int('Sans virgule')
  .min(0, 'De 0 à 100')
  .max(100, 'De 0 à 100');

const prescriptionFields = {
  prescriber: z.string().trim().max(80, '80 caractères au plus'),
  prescribedOn: isoDate.nullable(),
  lines: z
    .array(
      z
        .object({
          productId: uuid,
          quantity: quantitySchema.positive('La quantité doit être positive'),
        })
        .strict(),
    )
    .min(1, 'Ajoutez au moins un médicament')
    .max(30, '30 médicaments au plus')
    .refine(
      (lines) => new Set(lines.map((l) => l.productId)).size === lines.length,
      'Un médicament est écrit deux fois',
    ),
  insurerId: uuid.nullable(),
  coveragePercent: percent,
  /** The number of the patient at the insurance. */
  policyNumber: z.string().trim().max(40, '40 caractères au plus'),
};
export const createPrescriptionSchema = z
  .object({
    clientOperationId: uuid,
    customerId: z.uuid('Choisissez le patient'),
    prescriber: prescriptionFields.prescriber.default(''),
    prescribedOn: prescriptionFields.prescribedOn.default(null),
    lines: prescriptionFields.lines,
    insurerId: prescriptionFields.insurerId.default(null),
    coveragePercent: percent.default(0),
    policyNumber: prescriptionFields.policyNumber.default(''),
  })
  .strict()
  .refine((p) => p.insurerId !== null || p.coveragePercent === 0, {
    path: ['insurerId'],
    message: 'Choisissez l’assurance',
  });
export type CreatePrescriptionInput = z.infer<typeof createPrescriptionSchema>;

export const updatePrescriptionSchema = z
  .object({
    prescriber: prescriptionFields.prescriber.optional(),
    prescribedOn: prescriptionFields.prescribedOn.optional(),
    lines: prescriptionFields.lines.optional(),
    insurerId: prescriptionFields.insurerId.optional(),
    coveragePercent: percent.optional(),
    policyNumber: prescriptionFields.policyNumber.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à modifier');
export type UpdatePrescriptionInput = z.infer<typeof updatePrescriptionSchema>;

/** What the pharmacist read: another list since then asks to read again. */
export const verifyPrescriptionSchema = z
  .object({ version: z.number().int().min(1) })
  .strict();
export type VerifyPrescriptionInput = z.infer<typeof verifyPrescriptionSchema>;

/** Real money, received now. */
const moneyIn = z
  .object({
    method: z.enum(['cash', 'mobile_money', 'card'], {
      error: 'Choisissez comment il paie',
    }),
    provider: z.enum(MOBILE_MONEY_PROVIDERS).nullable().default(null),
    reference: z
      .string()
      .trim()
      .max(60, '60 caractères au plus')
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .default(null),
  })
  .strict()
  .refine((p) => (p.method === 'mobile_money') === (p.provider !== null), {
    path: ['provider'],
    message: 'Choisissez l’opérateur Mobile Money',
  });

export const servePrescriptionSchema = z
  .object({
    clientOperationId: uuid,
    /** What the screen showed: another price since then asks again. */
    expectedTotal: amountSchema,
    /** Null: the insurance pays everything. */
    payment: moneyIn.nullable().default(null),
  })
  .strict();
export type ServePrescriptionInput = z.infer<typeof servePrescriptionSchema>;

export const PRESCRIPTION_STEPS = [
  'received',
  'verified',
  'served',
  'settled',
] as const;
export type PrescriptionStep =
  (typeof PRESCRIPTION_STEPS)[number] | 'cancelled';
export const PRESCRIPTION_STEP_LABELS: Record<PrescriptionStep, string> = {
  received: 'Reçue',
  verified: 'Vérifiée',
  served: 'Servie',
  settled: 'Réglée',
  cancelled: 'Annulée',
};

export const PRESCRIPTION_PHOTOS_MAX = 4;

export interface PrescriptionLineDto {
  productId: string;
  label: string;
  unit: Unit;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  /** Null: not counted. */
  stockQuantity: number | null;
  /** Fewer in stock than asked. */
  missing: boolean;
  low: boolean;
}
export interface PrescriptionSummaryDto {
  id: string;
  patient: { id: string; name: string; phone: string };
  step: PrescriptionStep;
  medicines: number;
  receivedAt: string;
}
export interface PrescriptionDto extends PrescriptionSummaryDto {
  version: number;
  prescriber: string;
  prescribedOn: string | null;
  lines: PrescriptionLineDto[];
  total: number;
  insurer: { id: string; name: string } | null;
  coveragePercent: number;
  policyNumber: string;
  insurance: number;
  patientShare: number;
  verified: { by: string; at: string } | null;
  saleId: string | null;
  photos: { id: string }[];
  /** This person may check it. */
  canVerify: boolean;
}

// ---------------------------------------------------------------------------
// The insurances
// ---------------------------------------------------------------------------

export const createInsurerSchema = z
  .object({
    clientOperationId: uuid,
    name: z
      .string()
      .trim()
      .min(1, 'Donnez le nom de l’assurance')
      .max(120, '120 caractères au plus'),
    phone: z.string().trim().max(30, '30 caractères au plus').default(''),
    coveragePercent: percent,
  })
  .strict();
export type CreateInsurerInput = z.infer<typeof createInsurerSchema>;
export const updateInsurerSchema = z
  .object({ coveragePercent: percent })
  .strict();
export type UpdateInsurerInput = z.infer<typeof updateInsurerSchema>;

export const settleClaimsSchema = z
  .object({
    clientOperationId: uuid,
    saleIds: z
      .array(uuid)
      .min(1, 'Choisissez au moins un dossier')
      .max(200, '200 dossiers au plus'),
    payment: moneyIn,
  })
  .strict();
export type SettleClaimsInput = z.infer<typeof settleClaimsSchema>;

export interface InsurerDto {
  /** Also a customer: what it owes is its credit. */
  id: string;
  name: string;
  phone: string;
  coveragePercent: number;
  pending: number;
  pendingAmount: number;
}
export interface ClaimDto {
  saleId: string;
  saleNumber: number;
  prescriptionId: string;
  patient: string;
  policyNumber: string;
  amount: number;
  servedAt: string;
  settledAt: string | null;
}
export interface InsurerDetailDto extends InsurerDto {
  /** Waiting first, the oldest first; then the last ones paid. */
  claims: ClaimDto[];
}

export interface PharmacyDto {
  today: string;
  settings: PharmacySettingsDto;
  /** Lots to sell within `alertDays`, and what they are worth. */
  soon: { lots: number; value: number; until: string | null };
  expired: number;
  /** Null: this person does not see the prescriptions. */
  prescriptions: { open: number; toVerify: PrescriptionSummaryDto[] } | null;
  claims: number | null;
}
