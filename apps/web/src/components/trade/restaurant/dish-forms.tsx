'use client';

import {
  isFinished,
  recipeCost,
  UNITS,
  type DishDto,
  type Unit,
} from '@nagaw/shared';
import Link from 'next/link';
import { useActionState, useId, useState } from 'react';
import {
  createDish,
  saveDish,
  saveRecipe,
  setDishToday,
  setOnMenu,
} from '@/app/espace/salle/actions';
import { ActionForm } from '@/components/action-form';
import { CONTROL, FormField, SelectField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { buttonClasses } from '@/components/ui/button-styles';
import { initialFormState } from '@/lib/auth/form-state';
import { plates, typedQuantity } from '@/lib/restaurant';
import { tradeMoney } from '../money';
import { TradeRow, TradeTag } from '../parts';
import { TradeIcon } from '../trade-icon';
import { OneTouch } from './meal-forms';

function TodayForm({
  organizationId,
  dish,
}: {
  organizationId: string;
  dish: DishDto;
}) {
  const [state, action, pending] = useActionState(
    setDishToday,
    initialFormState,
  );
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="productId" value={dish.productId} />
      <FormMessage state={state} />
      <FormField
        id={`parts-${dish.productId}`}
        label="Parts prévues aujourd’hui"
        name="portions"
        inputMode="numeric"
        autoComplete="off"
        hint={`Laissez vide s’il n’y a pas de limite.${
          dish.sentToday > 0
            ? ` Déjà envoyées : ${plates(dish.sentToday)}.`
            : ''
        }`}
        defaultValue={dish.portions ?? ''}
        error={state.fieldErrors?.portions}
      />
      <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
      <SubmitButton
        variant="secondary"
        name="finished"
        value={dish.finished ? '0' : '1'}
        pendingLabel="Enregistrement…"
      >
        {dish.finished ? 'Il y en a encore' : 'C’est fini pour aujourd’hui'}
      </SubmitButton>
    </ActionForm>
  );
}

/** « Menu du jour »: how many plates, what is over. */
export function MenuRows({
  organizationId,
  dishes,
  label,
  currency,
  canCount,
  canEdit,
}: {
  organizationId: string;
  dishes: DishDto[];
  label: string;
  currency: string;
  canCount: boolean;
  canEdit: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const dish = dishes.find((d) => d.productId === open);
  return (
    <>
      <ul aria-label={label}>
        {dishes.map((d) => {
          const row = (
            <TradeRow
              title={d.name}
              detail={
                isFinished(d)
                  ? 'Fini pour aujourd’hui'
                  : d.left !== null
                    ? `Encore ${plates(d.left)}`
                    : d.sentToday > 0
                      ? `${plates(d.sentToday)} aujourd’hui`
                      : 'Sans limite'
              }
            >
              <span className="flex flex-col items-end gap-[3px]">
                {tradeMoney(d.price, currency)}
                {isFinished(d) && <TradeTag tone="danger">Fini</TradeTag>}
              </span>
            </TradeRow>
          );
          return (
            <li key={d.productId}>
              {canCount ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setOpen(d.productId)}
                  className="block w-full"
                >
                  {row}
                </button>
              ) : (
                row
              )}
            </li>
          );
        })}
      </ul>
      <BottomSheet
        open={Boolean(dish)}
        title={dish?.name ?? ''}
        onClose={() => setOpen(null)}
      >
        {dish && (
          <>
            <TodayForm
              // The answer of the kitchen: the form shows it.
              key={`${dish.productId} ${dish.portions} ${dish.finished}`}
              organizationId={organizationId}
              dish={dish}
            />
            {canEdit && (
              <Link
                href={`/espace/carte/${dish.productId}`}
                className="flex min-h-[44px] items-center font-bold text-trade-link underline underline-offset-4"
              >
                Temps, piment, recette et coût
              </Link>
            )}
          </>
        )}
      </BottomSheet>
    </>
  );
}

/** A product of the shop that is not on the card yet. */
export function PutOnMenu({
  organizationId,
  productId,
  name,
  on,
}: {
  organizationId: string;
  productId: string;
  name: string;
  on: boolean;
}) {
  return (
    <OneTouch
      action={setOnMenu}
      organizationId={organizationId}
      fields={{ productId, onMenu: on ? '1' : '0' }}
      className={buttonClasses('secondary')}
      label={on ? `Mettre ${name} à la carte` : `Retirer ${name} de la carte`}
    >
      {on ? 'Mettre à la carte' : 'Retirer de la carte'}
    </OneTouch>
  );
}

function KitchenFields({
  dish,
  defaultMinutes,
  errors,
}: {
  dish?: DishDto;
  defaultMinutes: number;
  errors: Record<string, string>;
}) {
  const id = useId();
  return (
    <>
      <FormField
        id={`${id}-temps`}
        label="Temps de préparation, en minutes (facultatif)"
        name="minutes"
        inputMode="numeric"
        autoComplete="off"
        hint={`Vide : ${defaultMinutes} minutes, comme les autres plats.`}
        defaultValue={dish?.minutes ?? ''}
        error={errors.minutes}
      />
      <label className="flex min-h-[48px] items-center gap-[12px] font-semibold">
        <input
          type="checkbox"
          name="spicy"
          defaultChecked={dish?.spicy}
          className="size-[24px] accent-ink"
        />
        On choisit la dose de piment
      </label>
      <FormField
        id={`${id}-cote`}
        label="À côté, au choix (facultatif)"
        name="sides"
        autoComplete="off"
        hint="Séparez par des virgules : riz, frites, salade. Le premier est servi si on ne dit rien."
        defaultValue={dish?.sides.join(', ')}
        error={errors.sides ?? errors['sides.0']}
      />
    </>
  );
}

export function NewDishForm({
  organizationId,
  categories,
  defaultMinutes,
}: {
  organizationId: string;
  categories: { id: string; name: string }[];
  defaultMinutes: number;
}) {
  const [state, action, pending] = useActionState(createDish, initialFormState);
  const [operationId] = useState(() => crypto.randomUUID());
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex w-full max-w-xl flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <FormMessage state={state} />
      <FormField
        label="Nom du plat"
        name="name"
        autoComplete="off"
        maxLength={120}
        error={errors.name}
      />
      <FormField
        label="Prix"
        name="salePrice"
        inputMode="numeric"
        autoComplete="off"
        error={errors.salePrice}
      />
      {categories.length > 0 && (
        <SelectField
          label="Rubrique (facultatif)"
          name="categoryId"
          defaultValue=""
          options={[
            { value: '', label: 'Sans rubrique' },
            ...categories.map((c) => ({ value: c.id, label: c.name })),
          ]}
          error={errors.categoryId}
        />
      )}
      <KitchenFields defaultMinutes={defaultMinutes} errors={errors} />
      <SubmitButton variant="gold" pendingLabel="Enregistrement…">
        Mettre à la carte
      </SubmitButton>
    </ActionForm>
  );
}

export function DishForm({
  organizationId,
  dish,
  defaultMinutes,
}: {
  organizationId: string;
  dish: DishDto;
  defaultMinutes: number;
}) {
  const [state, action, pending] = useActionState(saveDish, initialFormState);
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="productId" value={dish.productId} />
      <FormMessage state={state} />
      <KitchenFields
        dish={dish}
        defaultMinutes={defaultMinutes}
        errors={state.fieldErrors ?? {}}
      />
      <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
    </ActionForm>
  );
}

export interface IngredientOption {
  id: string;
  name: string;
  unit: Unit;
  unitCost: number | null;
}

/** What one plate takes: the cost follows at once. */
export function RecipeForm({
  organizationId,
  dish,
  ingredients,
  currency,
}: {
  organizationId: string;
  dish: DishDto;
  ingredients: IngredientOption[];
  currency: string;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(saveRecipe, initialFormState);
  const [lines, setLines] = useState(() =>
    dish.recipe.map((line) => ({
      productId: line.productId,
      quantity: String(line.quantity).replace('.', ','),
    })),
  );
  const known = new Map(ingredients.map((item) => [item.id, item]));
  const free = ingredients.filter(
    (item) => !lines.some((line) => line.productId === item.id),
  );
  const costed = lines.map((line) => ({
    quantity: typedQuantity(line.quantity) || 0,
    unitCost: known.get(line.productId)?.unitCost ?? null,
  }));
  const cost = recipeCost(costed);
  const without = lines.flatMap((line) => {
    const item = known.get(line.productId);
    return item && item.unitCost === null ? [item] : [];
  });
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="productId" value={dish.productId} />
      <input type="hidden" name="recipe" value={JSON.stringify(lines)} />
      <FormMessage state={state} />
      <ul aria-label="Pour une part">
        {lines.map((line, index) => {
          const item = known.get(line.productId);
          const name = item?.name ?? 'Ingrédient archivé';
          return (
            <li
              key={line.productId}
              className="flex items-center gap-[8px] border-b border-line py-[8px]"
            >
              <span className="min-w-0 flex-1 font-bold break-words">
                {name}
              </span>
              <input
                aria-label={`${name}, ${item ? UNITS[item.unit].label : 'quantité'}`}
                aria-invalid={
                  state.fieldErrors?.[`recipe.${index}.quantity`]
                    ? true
                    : undefined
                }
                inputMode="decimal"
                autoComplete="off"
                value={line.quantity}
                onChange={(event) => {
                  const quantity = event.currentTarget.value;
                  setLines(
                    lines.map((l, i) => (i === index ? { ...l, quantity } : l)),
                  );
                }}
                className={`${CONTROL} max-w-[92px] text-right`}
              />
              <span className="w-[56px] shrink-0 text-ink-muted">
                {item ? UNITS[item.unit].label : ''}
              </span>
              <button
                type="button"
                aria-label={`Enlever ${name}`}
                onClick={() => setLines(lines.filter((_, i) => i !== index))}
                className="flex size-[44px] shrink-0 items-center justify-center text-ink-muted"
              >
                <TradeIcon name="cross" size={20} stroke={2.8} />
              </button>
            </li>
          );
        })}
      </ul>
      {free.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="font-semibold">
            Ajouter un ingrédient
          </label>
          <select
            id={id}
            value=""
            onChange={(event) =>
              setLines([
                ...lines,
                { productId: event.currentTarget.value, quantity: '' },
              ])
            }
            className={CONTROL}
          >
            <option value="">Choisissez…</option>
            {free.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({UNITS[item.unit].label})
              </option>
            ))}
          </select>
        </div>
      )}
      {without.length > 0 && (
        <p className="text-ink-muted">
          Il manque le prix d’achat de{' '}
          {without.map((item, index) => (
            <span key={item.id}>
              {index > 0 && ', '}
              <Link
                href={`/espace/produits/${item.id}`}
                className="font-bold text-trade-link underline underline-offset-4"
              >
                {item.name}
              </Link>
            </span>
          ))}{' '}
          : sans lui, le coût ne se calcule pas.
        </p>
      )}
      {cost !== null && (
        <p
          role="status"
          className="flex justify-between border-t-2 border-ink pt-[8px] text-[1.1875rem] font-bold"
        >
          <span>Coût d’une part</span>
          <span className="tabular-nums">{tradeMoney(cost, currency)}</span>
        </p>
      )}
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer la recette
      </SubmitButton>
    </ActionForm>
  );
}
