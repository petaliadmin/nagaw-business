import {
  dueOf,
  firstPart,
  monthName,
  remainingOf,
  throughMonth,
  type FamilySummaryDto,
  type FeePart,
  type PupilDto,
  type SchoolSettingsDto,
} from '@nagaw/shared';

/** The three ways to read the families, in the address (ADR-093). */
export const FAMILY_VIEWS = {
  toutes: 'Toutes',
  retard: 'En retard',
  encaisser: 'À encaisser',
  jour: 'À jour',
} as const;
export type FamilyView = keyof typeof FAMILY_VIEWS;
export const familyView = (raw: unknown): FamilyView =>
  raw === 'retard' || raw === 'encaisser' || raw === 'jour' ? raw : 'toutes';

export const inView = (family: FamilySummaryDto, view: FamilyView): boolean =>
  view === 'toutes' ||
  (view === 'retard'
    ? family.state === 'late'
    : view === 'encaisser'
      ? family.due > 0
      : family.due === 0);

const plain = (words: string) =>
  words.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** « ndiaye », « fatou », « 77 123 »: a name of the family or its number. */
export function findFamilies(
  families: readonly FamilySummaryDto[],
  q: string,
): FamilySummaryDto[] {
  const wanted = plain(q).split(/\s+/).filter(Boolean);
  if (wanted.length === 0) return [...families];
  return families.filter((family) => {
    const words = plain(
      [
        family.name,
        family.parent.name,
        family.parent.phone.replace(/\s/g, ''),
        ...family.children.map((child) => child.firstName),
      ].join(' '),
    );
    return wanted.every((word) => words.includes(word));
  });
}

/** A page stays light on a slow network: the search finds the others. */
export const FAMILIES_SHOWN = 100;

/** « 3 enfants », « 1 enfant ». */
export const childrenCount = (count: number): string =>
  `${count} ${count > 1 ? 'enfants' : 'enfant'}`;
export const pupilsCount = (count: number): string =>
  `${count} ${count > 1 ? 'élèves' : 'élève'}`;

/** « Fatou, Ibrahima et Awa ». */
export function sayNames(names: readonly string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`;
}

/** « FN ». */
export const pupilInitials = (pupil: {
  firstName: string;
  lastName: string;
}): string =>
  `${pupil.firstName.charAt(0)}${pupil.lastName.charAt(0)}`.toUpperCase();

/** What the family is asked today, or, when all is paid, the next month. */
export function askedOf(
  pupils: readonly PupilDto[],
  through: string | null,
): { amount: number; month: string | null } {
  if (through) return { amount: throughMonth(through, pupils), month: through };
  const due = pupils.reduce((sum, pupil) => sum + dueOf(pupil.fees), 0);
  if (due > 0) return { amount: due, month: null };
  const [next] = pupils
    .flatMap((pupil) => pupil.fees)
    .flatMap((fee) => (fee.month && fee.remaining > 0 ? [fee.month] : []))
    .sort();
  return next
    ? { amount: throughMonth(next, pupils), month: next }
    : { amount: 0, month: null };
}

/** Half of it, in round notes: 25 000 of 45 000, 6 500 of 12 500. */
export const halfOf = (amount: number): number =>
  firstPart(amount, 2, amount >= 20_000 ? 5_000 : 500);

export const yearLeft = (pupils: readonly PupilDto[]): number =>
  pupils.reduce((sum, pupil) => sum + remainingOf(pupil.fees), 0);

/** The next day to pay: the 5th of the next month. */
export function nextPayday(today: string, { dueDay }: SchoolSettingsDto) {
  const [year, month] = today.split('-').map(Number) as [number, number];
  const at = year * 12 + month;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
}

/** « novembre et décembre », as the receipt says what was paid. */
export function monthsPaid(parts: readonly FeePart[]): string {
  const months = [...new Set(parts.map((part) => part.month))];
  return sayNames(
    months.map((month) => (month ? monthName(month) : 'inscription')),
  );
}

/** « 5 janvier ». */
export const shortDay = (day: string): string =>
  `${Number(day.slice(8))}${day.endsWith('-01') ? 'er' : ''} ${monthName(day.slice(0, 7))}`;

/** The message of a reminder: kind, exact, without shouting. */
export function reminderMessage(
  family: Pick<FamilySummaryDto, 'parent' | 'children' | 'late' | 'due'>,
  school: string,
  money: (amount: number) => string,
): string {
  const names = sayNames(family.children.map((child) => child.firstName));
  return `Bonjour ${family.parent.name}, il reste ${money(family.late || family.due)} à payer pour la scolarité de ${names}. Vous pouvez régler à l’école, en espèces ou par Mobile Money. Merci. ${school}`;
}

export const absenceMessage = (
  pupil: Pick<PupilDto, 'firstName' | 'parent' | 'class'>,
  school: string,
): string =>
  `Bonjour ${pupil.parent.name}, ${pupil.firstName} (${pupil.class.name}) n’est pas en classe aujourd’hui. Tout va bien ? ${school}`;
