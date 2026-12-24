import { z } from 'zod';

/**
 * Tailoring (ADR-087): what an order of a workshop adds to an ordinary
 * order (ADR-072) — measurements, the step of the workshop, the fitting
 * and the fabric. No money here.
 */

const uuid = z.uuid('Identifiant invalide');

/** The body, from top to bottom: the five of every outfit come first. */
export const MEASURES = {
  shoulders: 'Épaules',
  chest: 'Poitrine',
  waist: 'Taille',
  hips: 'Hanches',
  length: 'Longueur',
  neck: 'Encolure',
  sleeve: 'Manche',
  arm: 'Tour de bras',
  thigh: 'Cuisse',
  trousers: 'Longueur pantalon',
} as const;
export type MeasureKey = keyof typeof MEASURES;
export const MEASURE_KEYS = Object.keys(MEASURES) as MeasureKey[];
export const MAIN_MEASURES = MEASURE_KEYS.slice(0, 5);

/** Centimetres, by half: what a tape shows. */
const measure = z
  .number({ error: 'Tapez un nombre de centimètres' })
  .min(1, 'Trop petit')
  .max(300, '300 cm au plus')
  .refine((value) => Number.isInteger(value * 2), 'Au demi-centimètre près');

export type Measures = Partial<Record<MeasureKey, number>>;

export const createMeasurementSchema = z
  .object({
    clientOperationId: uuid,
    measures: z
      .object(
        Object.fromEntries(
          MEASURE_KEYS.map((key) => [key, measure.optional()]),
        ) as Record<MeasureKey, z.ZodOptional<typeof measure>>,
      )
      .strict()
      .refine(
        (values) => Object.values(values).some((v) => v !== undefined),
        'Tapez au moins une mesure',
      ),
    note: z.string().trim().max(200, '200 caractères au plus').default(''),
  })
  .strict();
export type CreateMeasurementInput = z.infer<typeof createMeasurementSchema>;

export interface MeasurementDto {
  id: string;
  customerId: string;
  measures: Measures;
  note: string;
  takenAt: string;
}

/** A customer with their last measurements, in the « Mesures » tool. */
export interface MeasuredCustomerDto {
  customer: { id: string; name: string; phone: string };
  last: MeasurementDto;
}

/** The measures that are not the same as before, in the order of the body. */
export function changedMeasures(
  before: Measures,
  after: Measures,
): MeasureKey[] {
  return MEASURE_KEYS.filter((key) => before[key] !== after[key]);
}

// ---------------------------------------------------------------------------

export const WORKSHOP_STEPS = [
  'measures',
  'cutting',
  'sewing',
  'ready',
] as const;
export type WorkshopStep = (typeof WORKSHOP_STEPS)[number];

export const WORKSHOP_STEP_LABELS: Record<WorkshopStep, string> = {
  measures: 'Mesures',
  cutting: 'Coupe',
  sewing: 'Couture',
  ready: 'Prêt',
};

export const workshopStepSchema = z
  .object({ step: z.enum(WORKSHOP_STEPS, { error: 'Étape inconnue' }) })
  .strict();
export type WorkshopStepInput = z.infer<typeof workshopStepSchema>;

/**
 * Where an order is in the workshop; null when it is not there: to confirm,
 * handed over, cancelled.
 */
export function workshopStepOf(
  status: string,
  step: 'cutting' | 'sewing' | null,
): WorkshopStep | null {
  if (status === 'received') return 'measures';
  if (status === 'in_preparation') return step ?? 'cutting';
  if (status === 'ready' || status === 'out_for_delivery') return 'ready';
  return null;
}

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ)');
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide (HH:MM)');

/** The day the customer tries the outfit on; null: no fitting. */
export const fittingSchema = z
  .object({ on: isoDate, time: time.nullable().default(null) })
  .strict();
export type FittingInput = z.infer<typeof fittingSchema>;

export const setFittingSchema = z
  .object({ fitting: fittingSchema.nullable() })
  .strict();
export type SetFittingInput = z.infer<typeof setFittingSchema>;

// ---------------------------------------------------------------------------

/** Colours of a fabric, to find an outfit without reading. */
export const FABRIC_COLORS = {
  blue: 'Bleu',
  green: 'Vert',
  red: 'Rouge',
  purple: 'Violet',
  pink: 'Rose',
  sky: 'Bleu ciel',
  gold: 'Doré',
  brown: 'Marron',
  black: 'Noir',
  white: 'Blanc',
} as const;
export type FabricColor = keyof typeof FABRIC_COLORS;

export const fabricSchema = z
  .object({
    /** « Bazin », « Wax »; the colour is said apart. */
    name: z.string().trim().max(60, '60 caractères au plus').default(''),
    color: z.enum(
      Object.keys(FABRIC_COLORS) as [FabricColor, ...FabricColor[]],
      {
        error: 'Choisissez une couleur',
      },
    ),
    meters: z
      .number({ error: 'Tapez un nombre de mètres' })
      .positive('Tapez un nombre de mètres')
      .max(500, '500 mètres au plus')
      .nullable()
      .default(null),
    /** Brought by the customer, or from the workshop. */
    fromCustomer: z.boolean().default(true),
    /** Taken from the stock of the workshop when it is cut (ADR-088). */
    productId: uuid.nullable().default(null),
  })
  .strict()
  .refine((f) => f.productId === null || !f.fromCustomer, {
    path: ['productId'],
    message: 'Un tissu du stock ne vient pas du client',
  })
  .refine((f) => f.productId === null || f.meters !== null, {
    path: ['meters'],
    message: 'Combien de mètres faut-il ?',
  });
export type FabricInput = z.infer<typeof fabricSchema>;

/** A fabric as an order keeps it. */
export type OrderFabric = Omit<FabricInput, 'productId'> & {
  productId?: string | null;
  /** It left the stock: it goes out once, and comes back once. */
  taken?: boolean;
};

/** Photos of one order: the model, the fabric, the outfit (ADR-088). */
export const ORDER_PHOTOS_MAX = 4;

export interface OrderPhotoDto {
  id: string;
  addedAt: string;
}

/**
 * What the customer sees with their link (ADR-088): their own outfit, and
 * nothing of the shop's business. Whoever has the link can open it.
 */
export interface PublicOrderDto {
  shopName: string;
  /** International digits, for WhatsApp; null when the shop gave none. */
  whatsapp: string | null;
  number: string;
  /** The first name only. */
  firstName: string;
  state: 'open' | 'delivered' | 'cancelled';
  step: WorkshopStep | null;
  outfits: { label: string; color: FabricColor | null }[];
  dueOn: string;
  fitting: FittingInput | null;
  remaining: number;
  currency: string;
  /** Today at the shop, to say « Aujourd’hui », « Demain ». */
  today: string;
}

export interface OrderEventDto {
  step: WorkshopStep;
  at: string;
  /** Who did it, as the shop knows them. */
  by: string;
}
