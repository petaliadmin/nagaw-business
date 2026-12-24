'use client';

import {
  UNITS,
  type Unit,
  type WorksiteKind,
  type WorksiteRecipe,
} from '@nagaw/shared';
import { useActionState, useId, useState } from 'react';
import { saveRecipe } from '@/app/espace/chantiers/actions';
import { ActionForm } from '@/components/action-form';
import { CONTROL, FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { initialFormState } from '@/lib/auth/form-state';
import { ALL_GOODS_UNIT_OPTIONS } from '@/lib/catalog/labels';
import { quantityText } from '@/lib/hardware';
import { TradeIcon } from '../trade-icon';

interface Row {
  key: string;
  label: string;
  unit: Unit;
  per: 'm2' | 'm3';
  quantity: string;
}

/** The rates of one kind of work: what this shop really uses. */
export function RecipeForm({
  organizationId,
  kind,
  recipe,
  products,
}: {
  organizationId: string;
  kind: WorksiteKind;
  recipe: WorksiteRecipe;
  products: { id: string; name: string; unit: Unit }[];
}) {
  const [state, action, pending] = useActionState(saveRecipe, initialFormState);
  const [rows, setRows] = useState<Row[]>(() =>
    recipe.materials.map((material, index) => ({
      key: String(index),
      label:
        products.find((product) => product.id === material.productId)?.name ??
        material.label,
      unit: material.unit,
      per: material.per,
      quantity: quantityText(material.quantity),
    })),
  );
  const listId = useId();
  const errors = state.fieldErrors ?? {};
  const change = (key: string, part: Partial<Row>) =>
    setRows((all) =>
      all.map((row) => (row.key === key ? { ...row, ...part } : row)),
    );
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="kind" value={kind} />
      <input
        type="hidden"
        name="materials"
        value={JSON.stringify(
          rows.map(({ label, unit, per, quantity }) => ({
            label,
            unit,
            per,
            quantity,
            productId:
              products.find((product) => product.name === label)?.id ?? null,
          })),
        )}
      />
      <FormMessage state={state} />
      <FormField
        id={`casse-${kind}`}
        label="Casse et chutes, en %"
        name="waste"
        inputMode="decimal"
        autoComplete="off"
        defaultValue={quantityText(recipe.wasteBasisPoints / 100)}
        error={errors['recipe.wasteBasisPoints']}
      />
      <datalist id={listId}>
        {products.map((product) => (
          <option key={product.id} value={product.name} />
        ))}
      </datalist>
      <ul aria-label="Matériaux" className="flex flex-col">
        {rows.map((row, index) => {
          const error = Object.entries(errors).find(([field]) =>
            field.startsWith(`recipe.materials.${index}.`),
          )?.[1];
          const named = row.label || `matériau ${index + 1}`;
          return (
            <li
              key={row.key}
              className="flex flex-col gap-[8px] border-b border-line py-[10px]"
            >
              <div className="flex gap-[8px]">
                <input
                  aria-label={`Matériau ${index + 1}`}
                  list={listId}
                  autoComplete="off"
                  maxLength={80}
                  value={row.label}
                  onChange={(event) => {
                    const label = event.currentTarget.value;
                    const product = products.find((p) => p.name === label);
                    change(row.key, {
                      label,
                      ...(product && { unit: product.unit }),
                    });
                  }}
                  className={CONTROL}
                />
                <button
                  type="button"
                  aria-label={`Retirer ${named}`}
                  onClick={() =>
                    setRows((all) => all.filter((r) => r.key !== row.key))
                  }
                  className="flex size-[44px] shrink-0 items-center justify-center"
                >
                  <TradeIcon name="cross" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-[8px]">
                <input
                  aria-label={`Quantité, ${named}`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={row.quantity}
                  onChange={(event) =>
                    change(row.key, { quantity: event.currentTarget.value })
                  }
                  className={CONTROL}
                />
                <select
                  aria-label={`Unité, ${named}`}
                  value={row.unit}
                  onChange={(event) =>
                    change(row.key, {
                      unit: event.currentTarget.value as Unit,
                    })
                  }
                  className={`${CONTROL} px-2`}
                >
                  {ALL_GOODS_UNIT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={`Pour quelle mesure, ${named}`}
                  value={row.per}
                  onChange={(event) =>
                    change(row.key, {
                      per: event.currentTarget.value as Row['per'],
                    })
                  }
                  className={`${CONTROL} px-2`}
                >
                  <option value="m2">par {UNITS.m2.label}</option>
                  <option value="m3">par {UNITS.m3.label}</option>
                </select>
              </div>
              {error && <p className="font-medium text-danger-ink">{error}</p>}
            </li>
          );
        })}
      </ul>
      {errors['recipe.materials'] && (
        <p className="font-medium text-danger-ink">
          {errors['recipe.materials']}
        </p>
      )}
      {rows.length < 12 && (
        <button
          type="button"
          onClick={() =>
            setRows((all) => [
              ...all,
              {
                key: crypto.randomUUID(),
                label: '',
                unit: 'piece',
                per: 'm2',
                quantity: '',
              },
            ])
          }
          className="min-h-[44px] self-start font-bold underline"
        >
          Ajouter un matériau
        </button>
      )}
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer le dosage
      </SubmitButton>
    </ActionForm>
  );
}
