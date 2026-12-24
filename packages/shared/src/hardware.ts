import { z } from 'zod';
import {
  quantityFitsUnit,
  quantitySchema,
  SERVICE_UNITS,
  UNIT_KEYS,
  UNITS,
  type Unit,
} from './catalog.js';

/**
 * Hardware shops (ADR-090): how much a worksite needs, and an order that
 * leaves in several deliveries.
 */

const uuid = z.uuid('Identifiant invalide');
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ)');

// ---------------------------------------------------------------------------
// What a worksite needs
// ---------------------------------------------------------------------------

export const WORKSITE_KINDS = ['wall', 'slab', 'tiles', 'roof'] as const;
export type WorksiteKind = (typeof WORKSITE_KINDS)[number];
export const WORKSITE_LABELS: Record<WorksiteKind, string> = {
  wall: 'Mur',
  slab: 'Dalle',
  tiles: 'Carrelage',
  roof: 'Toit',
};

/** The second side, in the words of the trade. */
export const WORKSITE_SIDES: Record<WorksiteKind, string> = {
  wall: 'Hauteur',
  slab: 'Largeur',
  tiles: 'Largeur',
  roof: 'Pente',
};

export const worksiteMaterialSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(1, 'Nommez le matériau')
      .max(80, '80 caractères au plus'),
    /** The product of the shop it is; null: written by hand on the quote. */
    productId: uuid.nullable(),
    unit: z.enum(UNIT_KEYS, { error: 'Unité inconnue' }),
    /** For one m², or for one m³ of concrete. */
    per: z.enum(['m2', 'm3'], { error: 'Choisissez m² ou m³' }),
    quantity: z
      .number({ error: 'Tapez une quantité' })
      .positive('Tapez une quantité')
      .max(10_000, '10 000 au plus'),
  })
  .strict();
export type WorksiteMaterial = z.infer<typeof worksiteMaterialSchema>;

const recipeSchema = z
  .object({
    /** Breakage and cuts, in basis points: 500 is 5 %. */
    wasteBasisPoints: z
      .number({ error: 'Tapez un pourcentage' })
      .int('Tapez un pourcentage')
      .min(0, 'Entre 0 et 50 %')
      .max(5000, 'Entre 0 et 50 %'),
    materials: z
      .array(worksiteMaterialSchema)
      .min(1, 'Gardez au moins un matériau')
      .max(12, '12 matériaux au plus'),
  })
  .strict();
export type WorksiteRecipe = z.infer<typeof recipeSchema>;

export const worksiteSettingsSchema = z
  .object({
    recipes: z
      .object({
        wall: recipeSchema,
        slab: recipeSchema,
        tiles: recipeSchema,
        roof: recipeSchema,
      })
      .strict(),
  })
  .strict();
export type WorksiteSettingsInput = z.infer<typeof worksiteSettingsSchema>;
export type WorksiteSettingsDto = WorksiteSettingsInput;

/** Changes one recipe, the others stay. */
export const worksiteRecipeSchema = z
  .object({ kind: z.enum(WORKSITE_KINDS), recipe: recipeSchema })
  .strict();
export type WorksiteRecipeInput = z.infer<typeof worksiteRecipeSchema>;

const material = (
  label: string,
  unit: Unit,
  quantity: number,
  per: 'm2' | 'm3' = 'm2',
): WorksiteMaterial => ({ label, productId: null, unit, per, quantity });

/** Common rates, to be changed by each shop: never a promise. */
export const WORKSITE_DEFAULTS: WorksiteSettingsDto = {
  recipes: {
    wall: {
      wasteBasisPoints: 500,
      materials: [
        material('Parpaings', 'piece', 12.5),
        material('Ciment 50 kg', 'sac', 0.23),
        material('Sable', 'm3', 0.0235),
      ],
    },
    slab: {
      wasteBasisPoints: 500,
      materials: [
        material('Ciment 50 kg', 'sac', 7, 'm3'),
        material('Sable', 'm3', 0.45, 'm3'),
        material('Gravier', 'm3', 0.8, 'm3'),
      ],
    },
    tiles: {
      wasteBasisPoints: 1000,
      materials: [
        material('Carrelage', 'm2', 1),
        material('Colle à carrelage 25 kg', 'sac', 0.2),
        material('Joint', 'kg', 0.3),
      ],
    },
    roof: {
      wasteBasisPoints: 1000,
      materials: [
        material('Tôle 2 m', 'piece', 0.6),
        material('Chevron', 'metre', 1.5),
        material('Vis à tôle', 'piece', 8),
      ],
    },
  },
};

export interface WorksiteSize {
  /** In metres. */
  length: number;
  side: number;
  /** Of a slab, in centimetres. */
  thickness: number;
}

export interface WorksiteNeed {
  material: WorksiteMaterial;
  quantity: number;
}

const tidy = (value: number) => Math.round(value * 1e6) / 1e6;
export const worksiteArea = (size: WorksiteSize) =>
  tidy(size.length * size.side);

/** Rounded up to what is sold: whole bags, tenths of a m³. */
export function worksiteNeeds(
  size: WorksiteSize,
  recipe: WorksiteRecipe,
): WorksiteNeed[] {
  const area = worksiteArea(size);
  const volume = (area * size.thickness) / 100;
  return recipe.materials.map((item) => {
    const exact = tidy(
      (item.per === 'm2' ? area : volume) *
        item.quantity *
        (1 + recipe.wasteBasisPoints / 10_000),
    );
    return {
      material: item,
      quantity: UNITS[item.unit].decimals
        ? Math.ceil(tidy(exact * 10)) / 10
        : Math.ceil(exact),
    };
  });
}

const metres = new Intl.NumberFormat('fr', { maximumFractionDigits: 2 });

/** « Mur de 20 m sur 2 m, 40 m² ». */
export const worksiteTitle = (kind: WorksiteKind, size: WorksiteSize): string =>
  `${WORKSITE_LABELS[kind]} de ${metres.format(size.length)} m sur ${metres.format(size.side)} m, ${metres.format(worksiteArea(size))} m²${kind === 'slab' ? `, ${metres.format(size.thickness)} cm` : ''}`;

// ---------------------------------------------------------------------------
// The worksite as an order, and its deliveries
// ---------------------------------------------------------------------------

export const WORKSITE_STEPS = [
  'quote',
  'accepted',
  'delivered',
  'paid',
] as const;
export type WorksiteStep = (typeof WORKSITE_STEPS)[number];
export const WORKSITE_STEP_LABELS: Record<WorksiteStep, string> = {
  quote: 'Devis',
  accepted: 'Accepté',
  delivered: 'Livré',
  paid: 'Payé',
};

/** Where an order is; null when cancelled or not accepted yet. */
export function worksiteStepOf(status: string): WorksiteStep | null {
  if (status === 'cancelled' || status === 'to_confirm') return null;
  if (status === 'delivered') return 'paid';
  return status === 'ready' ? 'delivered' : 'accepted';
}

/** A quote accepted by the customer becomes the order to deliver. */
export const orderFromQuoteSchema = z
  .object({
    clientOperationId: uuid,
    /** The day the first goods are expected. */
    dueOn: isoDate,
    deliveryAddress: z.string().trim().max(200, '200 caractères au plus'),
    deliveryLandmark: z
      .string()
      .trim()
      .max(200, '200 caractères au plus')
      .default(''),
    deliveryPhone: z
      .string()
      .trim()
      .max(30, '30 caractères au plus')
      .default(''),
  })
  .strict();
export type OrderFromQuoteInput = z.infer<typeof orderFromQuoteSchema>;

interface DeliverableLine {
  productId: string | null;
  label: string;
  unit: Unit;
  quantity: number;
  service?: boolean;
}

/** The same goods in two lines are one thing to load. */
export const lineKey = (line: { productId: string | null; label: string }) =>
  line.productId ?? `libre:${line.label}`;

export const isDeliverable = (line: DeliverableLine) =>
  !line.service && !(SERVICE_UNITS as readonly Unit[]).includes(line.unit);

const round3 = (value: number) => Math.round(value * 1000) / 1000;

export interface DeliveryProgress {
  key: string;
  label: string;
  unit: Unit;
  ordered: number;
  delivered: number;
  planned: number;
  /** Neither delivered nor planned. */
  left: number;
}

export function deliveryProgress(
  lines: readonly DeliverableLine[],
  deliveries: readonly {
    status: DeliveryStatus;
    lines: readonly { key: string; quantity: number }[];
  }[],
): DeliveryProgress[] {
  const rows = new Map<string, DeliveryProgress>();
  for (const line of lines.filter(isDeliverable)) {
    const key = lineKey(line);
    const row = rows.get(key);
    if (row) row.ordered = round3(row.ordered + line.quantity);
    else
      rows.set(key, {
        key,
        label: line.label,
        unit: line.unit,
        ordered: line.quantity,
        delivered: 0,
        planned: 0,
        left: 0,
      });
  }
  for (const { status, lines: loaded } of deliveries) {
    if (status === 'cancelled') continue;
    for (const { key, quantity } of loaded) {
      const row = rows.get(key);
      if (row) row[status] = round3(row[status] + quantity);
    }
  }
  return [...rows.values()].map((row) => ({
    ...row,
    left: Math.max(0, round3(row.ordered - row.delivered - row.planned)),
  }));
}

export const isAllDelivered = (rows: readonly DeliveryProgress[]) =>
  rows.length > 0 && rows.every((row) => row.delivered >= row.ordered);

export const DELIVERY_STATUSES = ['planned', 'delivered', 'cancelled'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

const deliveryFields = {
  plannedOn: isoDate,
  lines: z
    .array(
      z
        .object({
          key: z.string().min(1).max(200),
          quantity: quantitySchema.positive('La quantité doit être positive'),
        })
        .strict(),
    )
    .min(1, 'Chargez au moins un article')
    .max(100, '100 articles au plus')
    .refine(
      (lines) => new Set(lines.map((line) => line.key)).size === lines.length,
      'Un article est en double',
    ),
  note: z.string().trim().max(300, '300 caractères au plus').default(''),
};
export const createDeliverySchema = z
  .object({ ...deliveryFields, clientOperationId: uuid })
  .strict();
export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;
export const updateDeliverySchema = z.object(deliveryFields).strict();
export type UpdateDeliveryInput = z.infer<typeof updateDeliverySchema>;

/** Strokes on a sheet of 600 × 200: [x, y, x, y…], whole numbers. */
export const SIGNATURE_WIDTH = 600;
export const SIGNATURE_HEIGHT = 200;
const coordinate = z.number().int().min(0).max(SIGNATURE_WIDTH);
export const signatureSchema = z
  .array(
    z
      .array(coordinate)
      .min(2)
      .max(2000)
      .refine((stroke) => stroke.length % 2 === 0, 'Signature illisible'),
  )
  .min(1)
  .max(60, 'Signature trop longue')
  .refine(
    (strokes) => strokes.reduce((sum, s) => sum + s.length, 0) <= 6000,
    'Signature trop longue',
  );
export type Signature = z.infer<typeof signatureSchema>;

export const completeDeliverySchema = z
  .object({
    receiverName: z
      .string()
      .trim()
      .max(80, '80 caractères au plus')
      .default(''),
    signature: signatureSchema.nullable().default(null),
  })
  .strict();
export type CompleteDeliveryInput = z.infer<typeof completeDeliverySchema>;

/** The words of a quantity that does not fit its unit; '' when it does. */
export const quantityProblem = (quantity: number, unit: Unit, label: string) =>
  quantityFitsUnit(quantity, unit)
    ? ''
    : `Nombre entier attendu pour « ${label} ».`;

export interface DeliveryDto {
  id: string;
  number: number;
  status: DeliveryStatus;
  plannedOn: string;
  lines: { key: string; label: string; unit: Unit; quantity: number }[];
  note: string;
  receiverName: string;
  signature: Signature | null;
  deliveredAt: string | null;
}

export interface DeliveryOrderDto {
  id: string;
  number: string;
  subject: string;
  customer: { id: string; name: string; phone: string } | null;
  deliveryAddress: string;
  deliveryLandmark: string;
  deliveryPhone: string;
}

/** One delivery with its order: what is loaded, what was, what is left. */
export interface DeliveryDetailDto extends DeliveryDto {
  order: DeliveryOrderDto;
  /** How many deliveries of this order are not cancelled. */
  count: number;
  progress: DeliveryProgress[];
}

export interface DeliveryBoardDto {
  /** By day, the oldest first. */
  planned: (DeliveryDto & { order: DeliveryOrderDto; late: boolean })[];
  /** Accepted, with goods in no delivery yet. */
  toPlan: { order: DeliveryOrderDto; dueOn: string; left: number }[];
  /** The last ones delivered. */
  recent: (DeliveryDto & { order: DeliveryOrderDto })[];
}
