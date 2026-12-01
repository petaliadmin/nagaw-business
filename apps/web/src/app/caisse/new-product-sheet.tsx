'use client';

import { parseAmount, type ProductDto, type Unit } from '@nagaw/shared';
import { useId, useState } from 'react';
import { CONTROL } from '@/components/form-field';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { buttonClasses } from '@/components/ui/button-styles';
import { GOODS_UNIT_OPTIONS } from '@/lib/catalog/labels';

/** What the caisse sends to add a product (ADR-078). */
export interface NewProductValues {
  name: string;
  salePrice: number;
  unit: Unit;
  barcode: string;
}

export type CreateProductResult =
  { ok: true; product: ProductDto } | { ok: false; message: string };

/**
 * « Nouveau produit » from the caisse (ADR-078): a code was read that no
 * product has. Only what the sale needs: the name, the price and the
 * unit; the rest (photo, stock, category) is added later from the
 * product's page. The product then goes into the cart.
 */
export function NewProductSheet({
  code,
  currency,
  onCreate,
  onClose,
}: {
  /** The code read; null keeps the sheet closed. */
  code: string | null;
  currency: string;
  onCreate: (values: NewProductValues) => Promise<CreateProductResult>;
  onClose: () => void;
}) {
  const ids = useId();
  const [name, setName] = useState('');
  const [priceText, setPriceText] = useState('');
  const [unit, setUnit] = useState<Unit>('piece');
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Each code starts with an empty form.
  const [shownCode, setShownCode] = useState(code);
  if (code !== shownCode) {
    setShownCode(code);
    setName('');
    setPriceText('');
    setUnit('piece');
    setProblem(null);
  }

  async function submit() {
    if (!code || pending) return;
    const trimmed = name.trim();
    if (!trimmed) return setProblem('Donnez le nom du produit.');
    const salePrice = parseAmount(priceText, currency);
    if (salePrice === null || !Number.isFinite(salePrice) || salePrice <= 0)
      return setProblem('Tapez le prix en chiffres, par exemple 1500.');
    setPending(true);
    setProblem(null);
    const result = await onCreate({
      name: trimmed.slice(0, 120),
      salePrice,
      unit,
      barcode: code,
    });
    setPending(false);
    if (!result.ok) setProblem(result.message);
  }

  return (
    <BottomSheet open={code !== null} title="Nouveau produit" onClose={onClose}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className="flex flex-col gap-4"
      >
        <p className="rounded-2xl bg-canvas px-4 py-3 text-ink-muted">
          Code lu : <span className="font-bold text-ink">{code}</span>
        </p>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-name`} className="font-semibold">
            Nom du produit
          </label>
          <input
            id={`${ids}-name`}
            value={name}
            maxLength={120}
            autoComplete="off"
            onChange={(event) => setName(event.currentTarget.value)}
            className={CONTROL}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-price`} className="font-semibold">
              Prix de vente
            </label>
            <input
              id={`${ids}-price`}
              inputMode="decimal"
              autoComplete="off"
              value={priceText}
              onChange={(event) => setPriceText(event.currentTarget.value)}
              className={CONTROL}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-unit`} className="font-semibold">
              Unité
            </label>
            <select
              id={`${ids}-unit`}
              value={unit}
              onChange={(event) => setUnit(event.currentTarget.value as Unit)}
              className={CONTROL}
            >
              {GOODS_UNIT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {problem && (
          <p
            role="alert"
            className="rounded-2xl bg-warning-soft p-4 font-bold text-warning-ink"
          >
            {problem}
          </p>
        )}
        <p className="text-ink-muted">
          Photo, stock et catégorie s’ajoutent ensuite depuis la page du
          produit.
        </p>
        <button
          type="submit"
          disabled={pending}
          className={buttonClasses('primary', 'w-full')}
        >
          {pending ? 'Enregistrement…' : 'Enregistrer et ajouter au panier'}
        </button>
      </form>
    </BottomSheet>
  );
}
