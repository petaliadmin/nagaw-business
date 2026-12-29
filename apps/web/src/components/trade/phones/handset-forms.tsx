'use client';

import {
  formatImei,
  HANDSET_CONDITIONS,
  imeiDigits,
  type HandsetCondition,
} from '@nagaw/shared';
import { useActionState, useState } from 'react';
import {
  addHandset,
  recordWork,
  removeHandset,
} from '@/app/espace/telephones/actions';
import { ActionForm } from '@/components/action-form';
import { CONTROL, FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { SubmitButton } from '@/components/submit-button';
import { initialFormState } from '@/lib/auth/form-state';
import { Chip } from '../parts';
import { ImeiField } from './imei-field';

const CONDITIONS = Object.entries(HANDSET_CONDITIONS) as [
  HandsetCondition,
  string,
][];

/** « Ajouter un téléphone »: one IMEI on one product (ADR-091). */
export function AddHandsetForm({
  organizationId,
  imei: initialImei,
  takeBack,
  products,
}: {
  organizationId: string;
  imei: string;
  /** The shop sold it, and buys it again. */
  takeBack: boolean;
  products: { id: string; name: string; stock: number }[];
}) {
  const [state, action, pending] = useActionState(addHandset, initialFormState);
  const [operationId] = useState(() => crypto.randomUUID());
  const [imei, setImei] = useState(() =>
    initialImei ? formatImei(initialImei) : '',
  );
  const [condition, setCondition] = useState<HandsetCondition>(
    takeBack ? 'used' : 'new',
  );
  const [counted, setCounted] = useState(!takeBack);
  const errors = state.fieldErrors ?? {};
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex w-full max-w-xl flex-col gap-[18px]"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input type="hidden" name="condition" value={condition} />
      <input type="hidden" name="takeBack" value={takeBack ? '1' : ''} />
      <input type="hidden" name="addToStock" value={counted ? '' : '1'} />
      <FormMessage state={state} />
      {takeBack ? (
        <p className="text-[1.0625rem] font-bold">
          IMEI {formatImei(initialImei)}
          <input type="hidden" name="imei" value={initialImei} />
        </p>
      ) : (
        <ImeiField value={imei} onChange={setImei} error={errors.imei} />
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="productId" className="font-semibold">
          Quel modèle ?
        </label>
        <p id="modele-aide" className="text-ink-muted">
          Un de vos produits : c’est lui qui porte le prix et le stock.
        </p>
        <select
          id="productId"
          name="productId"
          defaultValue=""
          aria-describedby="modele-aide"
          aria-invalid={errors.productId ? true : undefined}
          className={CONTROL}
        >
          <option value="" disabled>
            Choisissez
          </option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}, {product.stock} en stock
            </option>
          ))}
        </select>
        {errors.productId && (
          <p className="font-medium text-danger-ink">{errors.productId}</p>
        )}
      </div>
      <div role="group" aria-labelledby="etat">
        <p id="etat" className="mb-[8px] font-semibold">
          État
        </p>
        <div className="flex flex-wrap gap-[8px]">
          {CONDITIONS.map(([value, label]) => (
            <Chip
              key={value}
              chosen={condition === value}
              className="px-[14px]"
              onClick={() => setCondition(value)}
            >
              {label}
            </Chip>
          ))}
        </div>
      </div>
      <div role="group" aria-labelledby="deja-compte">
        <p id="deja-compte" className="mb-[8px] font-semibold">
          Est-il déjà compté dans le stock ?
        </p>
        <div className="flex flex-wrap gap-[8px]">
          <Chip
            chosen={counted}
            className="px-[14px]"
            onClick={() => setCounted(true)}
          >
            Oui
          </Chip>
          <Chip
            chosen={!counted}
            className="px-[14px]"
            onClick={() => setCounted(false)}
          >
            Non, ajoutez-le
          </Chip>
        </div>
      </div>
      <FormField
        label="D’où vient-il ? (facultatif)"
        name="origin"
        maxLength={120}
        autoComplete="off"
        hint="Fournisseur, ou personne qui l’a vendu. Jamais montré au client."
        error={errors.origin}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        {imeiDigits(imei) && takeBack
          ? 'Reprendre ce téléphone'
          : 'Ajouter ce téléphone'}
      </SubmitButton>
    </ActionForm>
  );
}

/** « Batterie remplacée »: what was done before the sale. */
export function WorkForm({
  organizationId,
  handsetId,
}: {
  organizationId: string;
  handsetId: string;
}) {
  const [state, action, pending] = useActionState(recordWork, initialFormState);
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [label, setLabel] = useState('');
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.status === 'success') {
      setOperationId(crypto.randomUUID());
      setLabel('');
    }
  }
  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="handsetId" value={handsetId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <FormMessage state={state} />
      <FormField
        label="Ce qui a été fait"
        name="label"
        maxLength={80}
        autoComplete="off"
        placeholder="Batterie remplacée"
        hint="Visible dans le passeport : pas de nom, pas de numéro."
        value={label}
        onChange={(event) => setLabel(event.currentTarget.value)}
        error={state.fieldErrors?.label}
      />
      <SubmitButton pendingLabel="Enregistrement…">
        Noter ce travail
      </SubmitButton>
    </ActionForm>
  );
}

export function RemoveHandsetForm({
  organizationId,
  handsetId,
}: {
  organizationId: string;
  handsetId: string;
}) {
  const [state, action, pending] = useActionState(
    removeHandset,
    initialFormState,
  );
  return (
    <ActionForm
      action={action}
      pending={pending}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="handsetId" value={handsetId} />
      <p>
        Pour un numéro tapé par erreur. Le passeport ne s’ouvre plus ; le stock
        ne change pas.
      </p>
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Un instant…" variant="secondary">
        Retirer ce numéro
      </SubmitButton>
    </ActionForm>
  );
}
