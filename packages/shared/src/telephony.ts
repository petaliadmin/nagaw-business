import { z } from 'zod';
import { amountSchema } from './catalog.js';
import { MOBILE_MONEY_PROVIDERS } from './sales.js';

/**
 * Phone shops (ADR-091): the number of each phone (IMEI), its passport and
 * its guarantee, what is paid in several times, and the device of a repair.
 */

const uuid = z.uuid('Identifiant invalide');
const text = (max: number) =>
  z.string().trim().max(max, `${max} caractères au plus`).default('');

// --- IMEI -------------------------------------------------------------------

/** The check digit of the 14 first digits (Luhn). */
export function imeiCheckDigit(body: string): number {
  if (!/^\d{14}$/.test(body))
    throw new Error('Un IMEI commence par 14 chiffres');
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const digit = Number(body[i]);
    const value = i % 2 === 1 ? digit * 2 : digit;
    sum += value > 9 ? value - 9 : value;
  }
  return (10 - (sum % 10)) % 10;
}

export const isValidImei = (imei: string): boolean =>
  /^\d{15}$/.test(imei) &&
  imei !== '000000000000000' &&
  imeiCheckDigit(imei.slice(0, 14)) === Number(imei[14]);

/** What was typed or read, without spaces nor dashes. */
export const imeiDigits = (raw: string): string =>
  raw.replace(/^\s*imei\s*\d?\s*:/i, '').replace(/[\s./-]/g, '');

/** « 35 693803 564380 9 », as on the box. */
export const formatImei = (imei: string): string =>
  imei.replace(/^(\d{2})(\d{6})(\d{6})(\d)$/, '$1 $2 $3 $4');

/** All that others may see of it. */
export const imeiEnd = (imei: string): string => imei.slice(-4);

export const imeiSchema = z
  .string({ error: 'Scannez ou tapez l’IMEI' })
  .transform(imeiDigits)
  .refine((value) => /^\d{15}$/.test(value), 'Un IMEI a 15 chiffres')
  .refine(
    (value) => !/^\d{15}$/.test(value) || isValidImei(value),
    'Ce numéro n’est pas un IMEI : vérifiez les chiffres',
  );

// --- The phones of the shop -------------------------------------------------

export const HANDSET_CONDITIONS = {
  new: 'Neuf',
  refurbished: 'Reconditionné',
  used: 'Occasion',
} as const;
export type HandsetCondition = keyof typeof HANDSET_CONDITIONS;
const conditionSchema = z.enum(
  Object.keys(HANDSET_CONDITIONS) as [HandsetCondition, ...HandsetCondition[]],
  { error: 'Choisissez l’état' },
);

export const createHandsetSchema = z
  .object({
    clientOperationId: uuid,
    productId: uuid,
    imei: imeiSchema,
    condition: conditionSchema,
    /** « Acheté à M. Fall »: private. */
    origin: text(120),
    /** False: it is already counted in the stock. */
    addToStock: z.boolean().default(false),
    /** A phone the shop sold, and bought again: its passport goes on. */
    takeBack: z.boolean().default(false),
  })
  .strict();
export type CreateHandsetInput = z.infer<typeof createHandsetSchema>;

/** The twelve points of the check, in the order of the mock-up. */
export const CHECK_POINTS = {
  screen: 'Écran',
  touch: 'Tactile',
  sound: 'Son',
  micro: 'Micro',
  camera: 'Caméra',
  wifi: 'Wi-Fi',
  network: 'Réseau',
  charge: 'Charge',
  battery: 'Batterie',
  buttons: 'Boutons',
  gps: 'GPS',
  sensor: 'Capteur',
} as const;
export type CheckPoint = keyof typeof CHECK_POINTS;
export const CHECK_POINT_KEYS = Object.keys(CHECK_POINTS) as CheckPoint[];

export const handsetEventSchema = z.discriminatedUnion(
  'kind',
  [
    z
      .object({
        kind: z.literal('check'),
        clientOperationId: uuid,
        points: z
          .array(
            z.enum(CHECK_POINT_KEYS as [CheckPoint, ...CheckPoint[]], {
              error: 'Point inconnu',
            }),
          )
          .min(1, 'Touchez ce qui marche')
          .transform((points) =>
            CHECK_POINT_KEYS.filter((key) => points.includes(key)),
          ),
      })
      .strict(),
    z
      .object({
        kind: z.literal('work'),
        clientOperationId: uuid,
        label: z
          .string()
          .trim()
          .min(1, 'Dites ce qui a été fait')
          .max(80, '80 caractères au plus'),
      })
      .strict(),
  ],
  { error: 'Choix inconnu' },
);
export type HandsetEventInput = z.infer<typeof handsetEventSchema>;

/** Newest first. « repaired » comes from the repairs handed over. */
export interface HandsetEventDto {
  kind: 'sold' | 'taken_back' | 'check' | 'work' | 'repaired';
  /** Day at the shop. */
  on: string;
  label: string;
  /** Of a check. */
  points: number | null;
}

export interface InstallmentDto {
  dueOn: string;
  amount: number;
}

export interface HandsetSaleDto {
  saleId: string;
  saleNumber: number;
  soldOn: string;
  total: number;
  /** Null when who asks may not read the customers. */
  customer: { id: string; name: string; phone: string } | null;
  warrantyMonths: number;
  warrantyUntil: string | null;
  installments: InstallmentDto[];
}

export interface HandsetDto {
  id: string;
  imei: string;
  product: {
    id: string;
    name: string;
    salePrice: number;
    stockQuantity: number;
  };
  condition: HandsetCondition;
  /** Empty for a reader of the passport. */
  origin: string;
  /** The sale going on; null: it is in the shop. */
  sale: HandsetSaleDto | null;
  /** Points of the last check; null: never checked. */
  checked: number | null;
  createdAt: string;
}

export interface HandsetDetailDto extends HandsetDto {
  history: HandsetEventDto[];
  /** Opens the public passport. */
  passportToken: string;
}

export const handsetListQuerySchema = z
  .object({
    state: z.enum(['stock', 'sold', 'all']).default('all'),
    /** An IMEI, its end, or the name of the phone. */
    q: z.string().trim().max(60).optional(),
  })
  .strict();
export type HandsetListQuery = z.infer<typeof handsetListQuerySchema>;

/** What a scan says of a number. */
export interface ImeiLookupDto {
  imei: string;
  handset: HandsetDto | null;
}

// --- Guarantee and payments in several times --------------------------------

/** The same day, `months` later; the last day of a shorter month. */
export function addMonths(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(date, last)))
    .toISOString()
    .slice(0, 10);
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** What is left of a guarantee, for the contour that empties. */
export function warrantyLeft(
  sale: Pick<HandsetSaleDto, 'soldOn' | 'warrantyUntil'>,
  today: string,
): { days: number; percent: number } {
  if (!sale.warrantyUntil) return { days: 0, percent: 0 };
  const whole = Math.max(daysBetween(sale.soldOn, sale.warrantyUntil), 1);
  const days = Math.min(
    Math.max(daysBetween(today, sale.warrantyUntil), 0),
    whole,
  );
  return { days, percent: Math.round((days / whole) * 100) };
}

/**
 * « 3 fois »: round amounts each month, and what is left the first day, so
 * that the shop never waits for the odd francs.
 */
export function installmentPlan(
  total: number,
  times: number,
  day: string,
): { first: number; later: InstallmentDto[] } {
  if (times <= 1) return { first: total, later: [] };
  const share = Math.floor(total / times);
  const round = share >= 10_000 ? 5_000 : share >= 1_000 ? 500 : 1;
  const amount = Math.floor(share / round) * round;
  return {
    first: total - amount * (times - 1),
    later: Array.from({ length: times - 1 }, (_, index) => ({
      dueOn: addMonths(day, index + 1),
      amount,
    })),
  };
}

export const sellHandsetSchema = z
  .object({
    clientOperationId: uuid,
    customerId: uuid.nullable().default(null),
    /** What was agreed; the price of the product when it did not change. */
    price: amountSchema.positive('Tapez le prix'),
    warrantyMonths: z
      .number({ error: 'Choisissez la garantie' })
      .int()
      .min(0)
      .max(60, '60 mois au plus'),
    times: z.number({ error: 'En combien de fois ?' }).int().min(1).max(12),
    method: z.enum(['cash', 'mobile_money', 'card'], {
      error: 'Moyen de paiement inconnu',
    }),
    provider: z.enum(MOBILE_MONEY_PROVIDERS).nullable().default(null),
    reference: z
      .string()
      .trim()
      .max(60, '60 caractères au plus')
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .default(null),
    /** What the seller saw: another amount today is a conflict. */
    expectedFirst: amountSchema,
  })
  .strict()
  .refine((s) => (s.method === 'mobile_money') === (s.provider !== null), {
    path: ['provider'],
    message: 'Choisissez l’opérateur Mobile Money',
  })
  .refine((s) => s.times === 1 || s.customerId !== null, {
    path: ['customerId'],
    message: 'Choisissez le client : il paie en plusieurs fois.',
  });
export type SellHandsetInput = z.infer<typeof sellHandsetSchema>;

// --- Repairs ----------------------------------------------------------------

export const REPAIR_FAULTS = {
  screen: 'Écran',
  camera: 'Caméra',
  battery: 'Batterie',
  port: 'Prise',
} as const;
export type RepairFault = keyof typeof REPAIR_FAULTS;
export const REPAIR_FAULT_KEYS = Object.keys(REPAIR_FAULTS) as RepairFault[];
/** How the bill says it. */
export const REPAIR_LINES: Record<RepairFault, string> = {
  screen: 'Écran neuf',
  camera: 'Caméra neuve',
  battery: 'Batterie neuve',
  port: 'Prise de charge neuve',
};
export const LABOUR_LINE = 'Main d’œuvre';
/** The line of a repair whose price waits for the diagnosis. */
export const REPAIR_TO_PRICE = 'Réparation';

export const REPAIR_ACCESSORIES = {
  charger: 'Chargeur',
  case: 'Coque',
  sim: 'Carte SIM',
  memory: 'Carte mémoire',
} as const;
export type RepairAccessory = keyof typeof REPAIR_ACCESSORIES;

export const REPAIR_STEPS = [
  'received',
  'diagnosis',
  'repair',
  'ready',
] as const;
export type RepairStep = (typeof REPAIR_STEPS)[number];
export const REPAIR_STEP_LABELS: Record<RepairStep, string> = {
  received: 'Reçu',
  diagnosis: 'Diagnostic',
  repair: 'Réparation',
  ready: 'Prêt',
};

/** Where a repair is; null once handed over or cancelled. */
export function repairStepOf(
  status: string,
  step: 'diagnosis' | 'repair' | null,
): RepairStep | null {
  if (status === 'received') return 'received';
  if (status === 'in_preparation') return step ?? 'diagnosis';
  if (status === 'ready' || status === 'out_for_delivery') return 'ready';
  return null;
}

const accessories = z
  .array(
    z.enum(
      Object.keys(REPAIR_ACCESSORIES) as [
        RepairAccessory,
        ...RepairAccessory[],
      ],
      { error: 'Accessoire inconnu' },
    ),
  )
  .max(4)
  .transform((list) => [...new Set(list)]);
const optionalImei = z
  .union([z.literal('').transform(() => null), imeiSchema])
  .nullable();
/** A code in the notes is a door left open: refused where it is typed. */
const noCode = (value: string) =>
  !/\b(?:code|pin|mot de passe|sch[ée]ma)\b\D{0,12}\d{4,}/i.test(value);
const problem = text(300).refine(
  noCode,
  'Ne notez jamais le code du téléphone.',
);
const device = z
  .string()
  .trim()
  .min(1, 'Quel téléphone ?')
  .max(80, '80 caractères au plus');

/** What a repair adds to the order that carries it. */
export const repairInputSchema = z
  .object({
    device,
    imei: optionalImei.default(null),
    problem,
    accessories: accessories.default([]),
    backup: z.boolean().nullable().default(null),
    technician: text(60),
  })
  .strict();
export type RepairInput = z.infer<typeof repairInputSchema>;

export const updateRepairSchema = z
  .object({
    device: device.optional(),
    imei: optionalImei.optional(),
    problem: z
      .string()
      .trim()
      .max(300, '300 caractères au plus')
      .refine(noCode, 'Ne notez jamais le code du téléphone.')
      .optional(),
    accessories: accessories.optional(),
    backup: z.boolean().nullable().optional(),
    technician: z.string().trim().max(60, '60 caractères au plus').optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Aucun champ à modifier');
export type UpdateRepairInput = z.infer<typeof updateRepairSchema>;

export const repairStepSchema = z
  .object({ step: z.enum(REPAIR_STEPS, { error: 'Étape inconnue' }) })
  .strict();
export type RepairStepInput = z.infer<typeof repairStepSchema>;

export const acceptPriceSchema = z
  .object({
    /** The price that was shown: another one is asked again. */
    total: amountSchema,
  })
  .strict();
export type AcceptPriceInput = z.infer<typeof acceptPriceSchema>;

export interface RepairDto {
  device: string;
  imei: string | null;
  problem: string;
  accessories: RepairAccessory[];
  backup: boolean | null;
  technician: string;
  /** Null once handed over or cancelled. */
  step: RepairStep | null;
  underWarranty: boolean;
  /** Said yes to today's total; null: not yet, or to another price. */
  accepted: { at: string; by: 'link' | 'shop' } | null;
}

/** A price is missing until every line has its own. */
export const isPriced = (order: {
  lines: readonly { priceToSet?: boolean }[];
}): boolean => order.lines.every((line) => !line.priceToSet);

/** What the customer sees with their link: their phone, not the shop's. */
export interface PublicRepairDto {
  shopName: string;
  whatsapp: string | null;
  number: string;
  firstName: string;
  device: string;
  state: 'open' | 'delivered' | 'cancelled';
  step: RepairStep | null;
  lines: { label: string; amount: number }[];
  priced: boolean;
  underWarranty: boolean;
  total: number;
  remaining: number;
  acceptedAt: string | null;
  dueOn: string;
  dueTime: string | null;
  currency: string;
  timezone: string;
  today: string;
}

/** The passport behind the QR: never who bought it, nor the whole IMEI. */
export interface PublicHandsetDto {
  shopName: string;
  whatsapp: string | null;
  name: string;
  condition: HandsetCondition;
  imeiEnd: string;
  sold: boolean;
  soldOn: string | null;
  warrantyUntil: string | null;
  history: HandsetEventDto[];
  today: string;
}

// --- Settings and the day ---------------------------------------------------

export interface TelephonySettingsDto {
  faultPrices: Partial<Record<RepairFault, number>>;
  labour: number | null;
  warrantyMonths: number;
  maxInstallments: number;
}
export const TELEPHONY_DEFAULTS: TelephonySettingsDto = {
  faultPrices: {},
  labour: null,
  warrantyMonths: 6,
  maxInstallments: 3,
};
const faultPrice = amountSchema.nullable().optional();
export const telephonySettingsSchema = z
  .object({
    /** Null: no usual price. */
    faultPrices: z
      .object({
        screen: faultPrice,
        camera: faultPrice,
        battery: faultPrice,
        port: faultPrice,
      })
      .strict()
      .optional(),
    labour: amountSchema.nullable().optional(),
    warrantyMonths: z
      .number({ error: 'Combien de mois ?' })
      .int()
      .min(0)
      .max(60, '60 mois au plus')
      .optional(),
    maxInstallments: z
      .number({ error: 'Combien de fois ?' })
      .int()
      .min(1, '1 fois au moins')
      .max(12, '12 fois au plus')
      .optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Aucun champ à modifier');
export type TelephonySettingsInput = z.infer<typeof telephonySettingsSchema>;

/** A part some repairs wait for. */
export interface RepairPartDto {
  product: { id: string; name: string };
  /** Repairs not handed over that need it. */
  repairs: number;
  needed: number;
  stock: number;
}

/** A payment promised, whose day has come. */
export interface DueInstallmentDto extends InstallmentDto {
  handsetId: string;
  customer: { id: string; name: string; phone: string };
}

export interface TelephonyTodayDto {
  openRepairs: number;
  /** Repaired and waiting for their owner, the oldest first. */
  ready: { orderId: string; customerName: string; label: string }[];
  /** Parts of the open repairs, those that miss first. */
  parts: RepairPartDto[];
  /** Empty for who may not read the customers. */
  dueInstallments: DueInstallmentDto[];
}
