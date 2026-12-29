import {
  dishWishes,
  isFinished,
  type DishDto,
  type MealLineInput,
  type MealService,
  type SpiceLevel,
} from '@nagaw/shared';

/** The ways of the room, in the address and on the chips (ADR-092). */
export const SERVICE_VIEWS = {
  salle: 'table',
  emporter: 'takeaway',
  livraison: 'delivery',
} as const satisfies Record<string, MealService>;
export type ServiceView = keyof typeof SERVICE_VIEWS;
export const serviceView = (raw: unknown): ServiceView =>
  raw === 'emporter' || raw === 'livraison' ? raw : 'salle';

/** What the waiter is noting, before it goes to the kitchen. */
export interface Noted {
  productId: string;
  quantity: number;
  spice: SpiceLevel | null;
  side: string;
  note: string;
}
export type Wishes = Pick<Noted, 'spice' | 'side' | 'note'>;

/** A plate without a wish: normal pepper, the first thing beside it. */
export const plainPlate = (dish: Pick<DishDto, 'spicy' | 'sides'>): Wishes => ({
  spice: dish.spicy ? 'normal' : null,
  side: dish.sides[0] ?? '',
  note: '',
});
const same = (a: Wishes, b: Wishes) =>
  a.spice === b.spice && a.side === b.side && a.note === b.note;
export const hasWishes = (dish: Pick<DishDto, 'spicy' | 'sides'>): boolean =>
  dish.spicy || dish.sides.length > 0;

export const countOf = (noted: readonly Noted[], productId: string): number =>
  noted
    .filter((line) => line.productId === productId)
    .reduce((sum, line) => sum + line.quantity, 0);

export function addPlate(
  noted: readonly Noted[],
  productId: string,
  wishes: Wishes,
): Noted[] {
  const at = noted.findIndex(
    (line) => line.productId === productId && same(line, wishes),
  );
  return at < 0
    ? [...noted, { productId, quantity: 1, ...wishes }]
    : noted.map((line, i) =>
        i === at ? { ...line, quantity: line.quantity + 1 } : line,
      );
}

/** Takes one off: the last one noted, or one with these wishes. */
export function removePlate(
  noted: readonly Noted[],
  productId: string,
  wishes?: Wishes,
): Noted[] {
  const at = noted.findLastIndex(
    (line) => line.productId === productId && (!wishes || same(line, wishes)),
  );
  return noted.flatMap((line, i) =>
    i !== at
      ? [line]
      : line.quantity > 1
        ? [{ ...line, quantity: line.quantity - 1 }]
        : [],
  );
}

/** « Un sans piment »: a plain plate takes the wish, or one is added. */
export function wishPlate(
  noted: readonly Noted[],
  dish: Pick<DishDto, 'productId' | 'spicy' | 'sides'>,
  wishes: Wishes,
): Noted[] {
  const plain = plainPlate(dish);
  const known = noted.some(
    (line) => line.productId === dish.productId && same(line, plain),
  );
  return addPlate(
    known ? removePlate(noted, dish.productId, plain) : noted,
    dish.productId,
    wishes,
  );
}

/** « sans piment », or « 1 sans piment, 2 normal » when they differ. */
export function notedWords(
  noted: readonly Noted[],
  dish: Pick<DishDto, 'productId' | 'spicy' | 'sides'>,
): string {
  const lines = noted.filter((line) => line.productId === dish.productId);
  const words = (line: Noted) => dishWishes(line);
  if (lines.length === 0) return '';
  if (lines.length === 1) return words(lines[0]!);
  return lines
    .map((line) => `${line.quantity} ${words(line) || 'normal'}`)
    .join(' ; ');
}

export const notedTotal = (
  noted: readonly Noted[],
  dishes: readonly DishDto[],
): number =>
  noted.reduce(
    (sum, line) =>
      sum +
      line.quantity *
        (dishes.find((d) => d.productId === line.productId)?.price ?? 0),
    0,
  );

export const toLines = (noted: readonly Noted[]): MealLineInput[] =>
  noted.map((line) => ({ ...line }));

/** « Plats », « Boissons »: the categories of the shop, as it named them. */
export const NO_SECTION = 'Autres';
export function sectionsOf(dishes: readonly DishDto[]): string[] {
  const names = [
    ...new Set(dishes.flatMap((dish) => (dish.section ? [dish.section] : []))),
  ];
  return dishes.some((dish) => !dish.section) ? [...names, NO_SECTION] : names;
}
export const inSection = (dish: DishDto, section: string): boolean =>
  (dish.section ?? NO_SECTION) === section;

/** What the waiter must know before promising a plate. */
export function scarce(dishes: readonly DishDto[]): DishDto | null {
  const [least] = dishes
    .filter((dish) => dish.left !== null && !isFinished(dish))
    .sort((a, b) => a.left! - b.left!);
  return least ?? null;
}

export const plates = (count: number): string =>
  `${count} ${count > 1 ? 'parts' : 'part'}`;

/** « 1,5 »: what was typed, with a comma. */
export const typedQuantity = (value: string): number =>
  value.trim() === '' ? Number.NaN : Number(value.trim().replace(',', '.'));
