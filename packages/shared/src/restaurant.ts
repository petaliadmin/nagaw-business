import { z } from 'zod';
import { amountSchema, quantitySchema, type Unit } from './catalog.js';

/**
 * Restaurants (ADR-092): the tables, what is sent to the kitchen and how
 * long it takes, the card of the day, what a plate costs.
 */

const uuid = z.uuid('Identifiant invalide');
const text = (max: number) =>
  z.string().trim().max(max, `${max} caractères au plus`).default('');
const count = (min: number, max: number, message: string) =>
  z.number({ error: message }).int(message).min(min, message).max(max, message);

export const MEAL_SERVICES = ['table', 'takeaway', 'delivery'] as const;
export type MealService = (typeof MEAL_SERVICES)[number];
export const MEAL_SERVICE_LABELS: Record<MealService, string> = {
  table: 'En salle',
  takeaway: 'À emporter',
  delivery: 'Livraison',
};

/** « Table 4 », « Livraison 12 »: how the room and the kitchen say it. */
export function mealName(meal: {
  service: MealService;
  tableName: string | null;
  number: string;
}): string {
  if (meal.service === 'table' && meal.tableName)
    return /^\d/.test(meal.tableName)
      ? `Table ${meal.tableName}`
      : meal.tableName;
  return `${MEAL_SERVICE_LABELS[meal.service]} ${Number(meal.number.split('-').at(-1))}`;
}

// --- The hot pepper ---------------------------------------------------------

export const SPICE_LEVELS = ['none', 'little', 'normal', 'very'] as const;
export type SpiceLevel = (typeof SPICE_LEVELS)[number];
/** What the waiter chooses. */
export const SPICE_LABELS: Record<SpiceLevel, string> = {
  none: 'Sans piment',
  little: 'Un peu',
  normal: 'Normal',
  very: 'Très fort',
};
/** What the kitchen reads; a normal plate says nothing. */
export const SPICE_KITCHEN: Record<SpiceLevel, string> = {
  none: 'sans piment',
  little: 'peu pimenté',
  normal: '',
  very: 'très pimenté',
};

/** « sans piment, frites, sans oignon ». */
export const dishWishes = (line: {
  spice: SpiceLevel | null;
  side: string;
  note: string;
}): string =>
  [
    line.spice ? SPICE_KITCHEN[line.spice] : '',
    line.side.toLowerCase(),
    line.note,
  ]
    .filter(Boolean)
    .join(', ');

// --- The timer --------------------------------------------------------------

export type TimerState = 'calm' | 'soon' | 'late';

/** Green, then gold when little is left, then red. */
export function dishTimer(
  ticket: { sentAt: string; minutes: number },
  now: Date,
  warnMinutes: number,
): { elapsed: number; left: number; state: TimerState } {
  const elapsed = Math.max(
    0,
    Math.floor((now.getTime() - new Date(ticket.sentAt).getTime()) / 60_000),
  );
  const left = ticket.minutes - elapsed;
  return {
    elapsed,
    left,
    state: left < 0 ? 'late' : left <= warnMinutes ? 'soon' : 'calm',
  };
}

/** « À l’instant », « 14 min », « 1 h 05 ». */
export const waitText = (minutes: number): string =>
  minutes < 1
    ? 'À l’instant'
    : minutes < 60
      ? `${minutes} min`
      : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;

// --- The bill, shared -------------------------------------------------------

/**
 * What each one gives when a bill is shared: round amounts (no coin under
 * `step`), the last one pays what is left. Never more than the bill.
 */
export function billShares(
  remaining: number,
  people: number,
  step = 25,
): number[] {
  if (remaining <= 0 || people < 1) return [];
  const share = Math.ceil(remaining / people / step) * step;
  const shares: number[] = [];
  let left = remaining;
  for (let i = 0; i < people && left > 0; i += 1) {
    const part = i === people - 1 ? left : Math.min(share, left);
    shares.push(part);
    left -= part;
  }
  return shares;
}

// --- What a plate costs -----------------------------------------------------

export interface RecipeCostLine {
  quantity: number;
  /** Purchase price of one stock unit; null: never given. */
  unitCost: number | null;
}
/** Null when nothing is written, or when a purchase price is missing. */
export function recipeCost(lines: readonly RecipeCostLine[]): number | null {
  if (lines.length === 0) return null;
  let cost = 0;
  for (const line of lines) {
    if (line.unitCost === null) return null;
    cost += line.quantity * line.unitCost;
  }
  return Math.round(cost);
}

/** Plates that the stock still allows; null when no ingredient is counted. */
export function platesPossible(
  lines: readonly { quantity: number; stock: number | null }[],
): number | null {
  const counted = lines.filter((line) => line.stock !== null);
  if (counted.length === 0) return null;
  return Math.max(
    0,
    Math.min(
      // A gram lost to rounding is not a plate lost.
      ...counted.map((line) => Math.floor(line.stock! / line.quantity + 1e-6)),
    ),
  );
}

// --- Inputs -----------------------------------------------------------------

export const TABLE_SHAPES = ['square', 'round'] as const;
export type TableShape = (typeof TABLE_SHAPES)[number];
const seatsSchema = count(1, 20, 'Entre 1 et 20 places');
const tableName = z
  .string()
  .trim()
  .min(1, 'Donnez un nom ou un numéro')
  .max(12, '12 caractères au plus');

/** Several tables at once: they take the next free numbers. */
export const createTablesSchema = z
  .object({
    count: count(1, 50, 'Entre 1 et 50 tables'),
    seats: seatsSchema,
    shape: z.enum(TABLE_SHAPES).default('square'),
  })
  .strict();
export type CreateTablesInput = z.infer<typeof createTablesSchema>;

export const updateTableSchema = z
  .object({
    name: tableName.optional(),
    seats: seatsSchema.optional(),
    shape: z.enum(TABLE_SHAPES).optional(),
    archived: z.literal(true).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à modifier');
export type UpdateTableInput = z.infer<typeof updateTableSchema>;

export const restaurantSettingsSchema = z
  .object({
    dishMinutes: count(1, 240, 'Entre 1 et 240 minutes'),
    warnMinutes: count(0, 60, 'Entre 0 et 60 minutes'),
  })
  .strict();
export type RestaurantSettingsInput = z.infer<typeof restaurantSettingsSchema>;
export type RestaurantSettingsDto = RestaurantSettingsInput;
/** Before the shop chose its own. */
export const RESTAURANT_DEFAULTS: RestaurantSettingsDto = {
  dishMinutes: 20,
  warnMinutes: 5,
};

/** One line sent to the kitchen. */
export const mealLineSchema = z
  .object({
    productId: uuid,
    quantity: z
      .number({ error: 'Combien ?' })
      .int('Un nombre entier')
      .min(1, 'Au moins 1')
      .max(200, '200 au plus'),
    spice: z.enum(SPICE_LEVELS).nullable().default(null),
    side: text(30),
    note: text(80),
  })
  .strict();
export type MealLineInput = z.input<typeof mealLineSchema>;
const mealLines = z
  .array(mealLineSchema)
  .min(1, 'Choisissez au moins un plat')
  .max(50, '50 lignes au plus');

export const createMealSchema = z
  .object({
    clientOperationId: uuid,
    service: z.enum(MEAL_SERVICES),
    tableId: uuid.nullable().default(null),
    guests: count(1, 100, 'Entre 1 et 100 personnes').nullable().default(null),
    customerId: uuid.nullable().default(null),
    deliveryAddress: text(200),
    deliveryPhone: text(30),
    deliveryFee: amountSchema.default(0),
    note: text(300),
    lines: mealLines,
  })
  .strict()
  .refine((m) => (m.service === 'table') === (m.tableId !== null), {
    path: ['tableId'],
    message: 'Choisissez la table',
  })
  .refine((m) => m.service !== 'table' || m.guests !== null, {
    path: ['guests'],
    message: 'Combien de personnes ?',
  })
  .refine((m) => m.service !== 'delivery' || m.deliveryAddress !== '', {
    path: ['deliveryAddress'],
    message: 'Où faut-il livrer ?',
  })
  .refine((m) => m.service !== 'delivery' || m.customerId !== null, {
    path: ['customerId'],
    message: 'Choisissez le client à livrer.',
  })
  .refine(
    (m) =>
      m.service === 'delivery' ||
      (m.deliveryFee === 0 && m.deliveryAddress === ''),
    { path: ['deliveryFee'], message: 'Pas de livraison pour ce repas' },
  );
export type CreateMealInput = z.infer<typeof createMealSchema>;

/** More dishes for a meal that is already running. */
export const addRoundSchema = z
  .object({ clientOperationId: uuid, lines: mealLines })
  .strict();
export type AddRoundInput = z.infer<typeof addRoundSchema>;

/** Change table, or how many they are. */
export const moveMealSchema = z
  .object({
    tableId: uuid.optional(),
    guests: count(1, 100, 'Entre 1 et 100 personnes').optional(),
    billAsked: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à modifier');
export type MoveMealInput = z.infer<typeof moveMealSchema>;

export const TICKET_STEPS = ['cooking', 'ready', 'served'] as const;
export type TicketStep = (typeof TICKET_STEPS)[number];
export const ticketStepSchema = z
  .object({ step: z.enum(TICKET_STEPS, { error: 'Étape inconnue' }) })
  .strict();
export type TicketStepInput = z.infer<typeof ticketStepSchema>;

export const removeTicketLineSchema = z
  .object({ line: z.number().int().min(0).max(49) })
  .strict();
export type RemoveTicketLineInput = z.infer<typeof removeTicketLineSchema>;

const dishFields = {
  minutes: count(1, 240, 'Entre 1 et 240 minutes').nullable(),
  spicy: z.boolean(),
  sides: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'Donnez un nom')
        .max(30, '30 caractères au plus'),
    )
    .max(8, '8 au plus')
    .transform((sides) => [...new Set(sides)]),
};
/** Put a product on the card, or change what the card says of it. */
export const dishSchema = z
  .object({
    onMenu: z.boolean().optional(),
    minutes: dishFields.minutes.optional(),
    spicy: dishFields.spicy.optional(),
    sides: dishFields.sides.optional(),
    /** For one plate, in the unit of the stock. */
    recipe: z
      .array(
        z
          .object({
            productId: uuid,
            quantity: quantitySchema.positive('La quantité doit être positive'),
          })
          .strict(),
      )
      .max(30, '30 ingrédients au plus')
      .refine(
        (lines) => new Set(lines.map((l) => l.productId)).size === lines.length,
        'Un ingrédient ne se met qu’une fois',
      )
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Aucun champ à modifier');
export type DishInput = z.infer<typeof dishSchema>;

/** The day only: tomorrow the dish is back, without a limit. */
export const dishTodaySchema = z
  .object({
    /** Plates planned today; null: no limit. */
    portions: count(0, 10_000, 'Entre 0 et 10 000 parts').nullable(),
    finished: z.boolean(),
  })
  .strict();
export type DishTodayInput = z.infer<typeof dishTodaySchema>;

// --- What the API answers ---------------------------------------------------

export interface TicketLineDto {
  productId: string;
  label: string;
  quantity: number;
  unitPrice: number;
  spice: SpiceLevel | null;
  side: string;
  note: string;
  /** Taken off before it was cooked: it is not paid. */
  removed: boolean;
}

export interface TicketDto {
  id: string;
  position: number;
  step: TicketStep;
  lines: TicketLineDto[];
  minutes: number;
  sentAt: string;
  readyAt: string | null;
  servedAt: string | null;
}

/** On an order (ADR-072): what makes it a meal. */
export interface MealDto {
  service: MealService;
  table: { id: string; name: string } | null;
  guests: number | null;
  billAskedAt: string | null;
  /** « Table 4 », « Livraison 12 ». */
  name: string;
  /** Oldest first, without those that were emptied. */
  tickets: TicketDto[];
}

/** To cook, to carry, served, or waiting to pay. */
export type MealState = 'cooking' | 'ready' | 'served' | 'bill';
export function mealStateOf(meal: {
  billAskedAt: unknown;
  steps: readonly TicketStep[];
}): MealState {
  // Hot plates first: they do not wait for the bill.
  if (meal.steps.includes('ready')) return 'ready';
  if (meal.billAskedAt) return 'bill';
  return meal.steps.includes('cooking') ? 'cooking' : 'served';
}

export interface MealSummaryDto {
  orderId: string;
  name: string;
  service: MealService;
  state: MealState;
  guests: number | null;
  customerName: string | null;
  total: number;
  remaining: number;
  startedAt: string;
}

export interface DiningTableDto {
  id: string;
  name: string;
  seats: number;
  shape: TableShape;
  meal: MealSummaryDto | null;
}

export interface FloorDto {
  settings: RestaurantSettingsDto;
  tables: DiningTableDto[];
  /** Taken away and delivered, oldest first. */
  away: MealSummaryDto[];
  kitchen: { cooking: number; ready: number };
  /** Ingredients to buy again: how many plates they still allow. */
  toBuy: { productId: string; name: string; plates: number }[];
}

export interface KitchenTicketDto extends TicketDto {
  orderId: string;
  name: string;
}
export interface KitchenDto {
  settings: RestaurantSettingsDto;
  /** Oldest first. */
  cooking: KitchenTicketDto[];
  ready: KitchenTicketDto[];
}

export interface RecipeLineDto {
  productId: string;
  name: string;
  unit: Unit;
  quantity: number;
  /** Purchase price of today, and of the day the recipe was written. */
  unitCost: number | null;
  writtenCost: number | null;
}

export interface DishDto {
  productId: string;
  name: string;
  section: string | null;
  price: number;
  onMenu: boolean;
  /** Null: the time of the shop. */
  minutes: number | null;
  spicy: boolean;
  sides: string[];
  /** Today only. */
  portions: number | null;
  finished: boolean;
  sentToday: number;
  /** Plates that can still be sent today; null: no limit. */
  left: number | null;
  recipe: RecipeLineDto[];
  cost: number | null;
  /** Its cost the day the recipe was written. */
  writtenCost: number | null;
}

/** What can no longer be sent. */
export const isFinished = (dish: {
  finished: boolean;
  left: number | null;
}): boolean => dish.finished || dish.left === 0;

/** « Le poisson a augmenté »: the ingredient that weighs the most. */
export function costChange(
  dish: Pick<DishDto, 'cost' | 'writtenCost' | 'recipe'>,
): { amount: number; ingredient: string } | null {
  if (dish.cost === null || dish.writtenCost === null) return null;
  const amount = dish.cost - dish.writtenCost;
  if (amount === 0) return null;
  const weight = (line: RecipeLineDto) =>
    ((line.unitCost ?? 0) - (line.writtenCost ?? 0)) *
    line.quantity *
    Math.sign(amount);
  const [heaviest] = [...dish.recipe].sort((a, b) => weight(b) - weight(a));
  return { amount, ingredient: heaviest!.name };
}
