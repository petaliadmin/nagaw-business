'use client';

import type {
  DiningTableDto,
  RestaurantSettingsDto,
  TableShape,
} from '@nagaw/shared';
import { useActionState, useId, useState } from 'react';
import {
  addTables,
  saveRestaurantSettings,
  saveTable,
} from '@/app/espace/salle/actions';
import { ActionForm } from '@/components/action-form';
import { FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { buttonClasses } from '@/components/ui/button-styles';
import { initialFormState } from '@/lib/auth/form-state';
import { TradeRow } from '../parts';

function ShapeField({ value = 'square' }: { value?: TableShape }) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-semibold">Forme</legend>
      <div className="flex gap-[8px]">
        {(
          [
            ['square', 'Carrée'],
            ['round', 'Ronde'],
          ] as const
        ).map(([shape, label]) => (
          <label
            key={shape}
            className="flex h-[48px] cursor-pointer items-center rounded-[24px] border-2 border-ink px-[18px] font-bold focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus has-checked:bg-ink has-checked:text-canvas"
          >
            <input
              type="radio"
              name="shape"
              value={shape}
              defaultChecked={shape === value}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AddTablesForm({
  organizationId,
  first,
}: {
  organizationId: string;
  /** No table yet: a whole room is proposed. */
  first: boolean;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(addTables, initialFormState);
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <FormMessage state={state} />
      <FormField
        id={`${id}-nombre`}
        label="Combien de tables ?"
        name="count"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={first ? '' : 1}
        error={state.fieldErrors?.count}
        hint="Elles prennent les numéros suivants : 1, 2, 3…"
      />
      <FormField
        id={`${id}-places`}
        label="Places par table"
        name="seats"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={4}
        error={state.fieldErrors?.seats}
      />
      <ShapeField />
      <SubmitButton pendingLabel="Ajout…">Ajouter les tables</SubmitButton>
    </ActionForm>
  );
}

function TableForm({
  organizationId,
  table,
}: {
  organizationId: string;
  table: DiningTableDto;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(saveTable, initialFormState);
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-[14px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="tableId" value={table.id} />
      <FormMessage state={state} />
      <FormField
        id={`${id}-nom`}
        label="Numéro ou nom"
        name="name"
        maxLength={12}
        autoComplete="off"
        defaultValue={table.name}
        error={state.fieldErrors?.name}
      />
      <FormField
        id={`${id}-places`}
        label="Places"
        name="seats"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={table.seats}
        error={state.fieldErrors?.seats}
      />
      <ShapeField value={table.shape} />
      <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
      <SubmitButton
        variant="secondary"
        name="archived"
        value="1"
        pendingLabel="Retrait…"
      >
        Retirer cette table
      </SubmitButton>
    </ActionForm>
  );
}

export function TablesList({
  organizationId,
  tables,
}: {
  organizationId: string;
  tables: DiningTableDto[];
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const table = tables.find((t) => t.id === editing);
  return (
    <>
      <ul aria-label="Tables">
        {tables.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setEditing(t.id)}
              className="block w-full"
            >
              <TradeRow
                title={/^\d/.test(t.name) ? `Table ${t.name}` : t.name}
                detail={`${t.seats} ${t.seats > 1 ? 'places' : 'place'}, ${t.shape === 'round' ? 'ronde' : 'carrée'}`}
              >
                <span className={buttonClasses('secondary')}>Modifier</span>
              </TradeRow>
            </button>
          </li>
        ))}
      </ul>
      <BottomSheet
        open={Boolean(table)}
        title={table ? `Table ${table.name}` : ''}
        onClose={() => setEditing(null)}
      >
        {table && (
          <TableForm
            key={table.id}
            organizationId={organizationId}
            table={table}
          />
        )}
      </BottomSheet>
    </>
  );
}

export function RestaurantSettingsForm({
  organizationId,
  settings,
}: {
  organizationId: string;
  settings: RestaurantSettingsDto;
}) {
  const [state, action, pending] = useActionState(
    saveRestaurantSettings,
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
      <FormMessage state={state} />
      <FormField
        label="Temps habituel d’un plat, en minutes"
        name="dishMinutes"
        inputMode="numeric"
        autoComplete="off"
        hint="Chaque plat peut avoir le sien, dans « Menu du jour »."
        defaultValue={settings.dishMinutes}
        error={state.fieldErrors?.dishMinutes}
      />
      <FormField
        label="Prévenir combien de minutes avant ?"
        name="warnMinutes"
        inputMode="numeric"
        autoComplete="off"
        hint="Le minuteur passe du vert à l’or."
        defaultValue={settings.warnMinutes}
        error={state.fieldErrors?.warnMinutes}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        Enregistrer les temps
      </SubmitButton>
    </ActionForm>
  );
}
