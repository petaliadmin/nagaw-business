'use client';

import {
  UNITS,
  WORKSITE_KINDS,
  WORKSITE_LABELS,
  WORKSITE_SIDES,
  formatQuantity,
  parseAmount,
  perUnit,
  worksiteArea,
  worksiteNeeds,
  worksiteTitle,
  type WorksiteKind,
  type WorksiteSettingsDto,
} from '@nagaw/shared';
import Link from 'next/link';
import {
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createWorksiteQuote } from '@/app/espace/chantiers/actions';
import { ActionForm } from '@/components/action-form';
import { CONTROL, FormField } from '@/components/form-field';
import { FormMessage } from '@/components/form-message';
import { initialFormState } from '@/lib/auth/form-state';
import {
  addNeeds,
  priceFor,
  productOf,
  quantityOf,
  stockWords,
  type QuoteDraftLine,
  type WorksiteProduct,
} from '@/lib/hardware';
import { tradeMoney } from '../money';
import { Chip, TRADE_ACTION, TradeNote, TradeRow } from '../parts';
import { TradeIcon } from '../trade-icon';
import { WorksiteArt } from './worksite-art';

const capitalized = (words: string) =>
  words.charAt(0).toUpperCase() + words.slice(1);

function Measure({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-[4px]">
      <label htmlFor={id} className="font-semibold">
        {label}
        <span className="sr-only">
          {unit === 'm' ? ' en mètres' : ' en centimètres'}
        </span>
      </label>
      <span className="flex h-[48px] items-center rounded-[18px] border-2 border-ink px-[12px] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          maxLength={7}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          className="w-[20px] min-w-0 flex-1 bg-transparent text-[1.1875rem] font-bold outline-none"
        />
        <span aria-hidden className="text-ink-muted">
          {unit}
        </span>
      </span>
    </div>
  );
}

function Bottom({
  onBack,
  children,
}: {
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 flex gap-[10px] border-t border-line bg-canvas px-[16px] pt-[12px] pb-[calc(16px+env(safe-area-inset-bottom))] md:static md:border-0 md:p-0">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label="Revenir au calcul"
          className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[29px] border-2 border-ink"
        >
          <TradeIcon name="back" stroke={2.6} />
        </button>
      )}
      {children}
    </div>
  );
}

/**
 * « Calculer un chantier » (ADR-090): sizes give quantities, quantities
 * give a quote. Every price and quantity can be changed before it leaves.
 */
export function Estimator({
  organizationId,
  currency,
  settings,
  products,
  customers,
  canSetRates,
  customerId: chosen,
}: {
  organizationId: string;
  currency: string;
  settings: WorksiteSettingsDto;
  products: WorksiteProduct[];
  customers: { id: string; name: string; wholesale: boolean }[];
  canSetRates: boolean;
  customerId?: string;
}) {
  const [state, action, pending] = useActionState(
    createWorksiteQuote,
    initialFormState,
  );
  const [operationId] = useState(() => crypto.randomUUID());
  const [quoting, setQuoting] = useState(false);
  const [kind, setKind] = useState<WorksiteKind>('wall');
  const [length, setLength] = useState('20');
  const [side, setSide] = useState('2');
  const [thickness, setThickness] = useState('10');
  const [lines, setLines] = useState<QuoteDraftLine[]>([]);
  const [subject, setSubject] = useState('');
  const [customerId, setCustomerId] = useState(chosen ?? '');
  const [fee, setFee] = useState('');
  const [adding, setAdding] = useState('');
  const [problem, setProblem] = useState('');
  const listId = useId();

  const size = {
    length: quantityOf(length),
    side: quantityOf(side),
    thickness: quantityOf(thickness),
  };
  const recipe = settings.recipes[kind];
  const ready =
    size.length > 0 && size.side > 0 && (kind !== 'slab' || size.thickness > 0);
  const needs = ready ? worksiteNeeds(size, recipe) : [];
  const byId = new Map(products.map((product) => [product.id, product]));
  const wholesale =
    customers.find((customer) => customer.id === customerId)?.wholesale ??
    false;
  const money = (value: number) => tradeMoney(value, currency);
  /** As typed, or the price of the product for this customer. */
  const priceOf = (line: QuoteDraftLine): number | null => {
    if (line.price !== null)
      return line.price.trim() === ''
        ? null
        : parseAmount(line.price, currency);
    const product = line.productId ? byId.get(line.productId) : undefined;
    return product ? priceFor(product, wholesale) : null;
  };
  const typedPrice = (line: QuoteDraftLine) =>
    line.price ?? String(priceOf(line) ?? '');
  const total =
    lines.reduce(
      (sum, line) =>
        sum + Math.round((priceOf(line) ?? 0) * quantityOf(line.quantity)),
      0,
    ) + (parseAmount(fee || '0', currency) ?? 0);
  const errors = state.fieldErrors ?? {};
  const lineError = Object.entries(errors).find(([field]) =>
    field.startsWith('lines'),
  )?.[1];

  // Focus follows the step, so that a screen reader says where it is.
  const title = useRef<HTMLHeadingElement>(null);
  const before = useRef(quoting);
  useEffect(() => {
    if (before.current === quoting) return;
    before.current = quoting;
    title.current?.focus();
    window.scrollTo({ top: 0 });
  }, [quoting]);

  const change = (key: string, part: Partial<QuoteDraftLine>) => {
    setProblem('');
    setLines((all) =>
      all.map((line) => (line.key === key ? { ...line, ...part } : line)),
    );
  };
  function toQuote() {
    if (!ready) {
      setProblem('Tapez les dimensions.');
      return;
    }
    setProblem('');
    setLines((all) => addNeeds(all, needs, products));
    const work = worksiteTitle(kind, size);
    setSubject((said) => (said ? `${said} ; ${work}` : work).slice(0, 120));
    setQuoting(true);
  }
  function addProduct(name: string) {
    setAdding(name);
    const product = products.find((p) => p.name === name);
    if (!product) return;
    setAdding('');
    setLines((all) =>
      all.some((line) => line.key === product.id)
        ? all
        : [
            ...all,
            {
              key: product.id,
              productId: product.id,
              label: product.name,
              unit: product.unit,
              quantity: '1',
              price: null,
            },
          ],
    );
  }
  /** What is missing, said before the server has to. */
  const missing = () => {
    if (!customerId) return 'Choisissez le client.';
    if (lines.length === 0) return 'Ajoutez au moins un article.';
    for (const line of lines) {
      const quantity = quantityOf(line.quantity);
      if (quantity <= 0) return `Tapez la quantité de « ${line.label} ».`;
      if (!UNITS[line.unit].decimals && !Number.isInteger(quantity))
        return `Nombre entier attendu pour « ${line.label} ».`;
      if (priceOf(line) === null) return `Tapez le prix de « ${line.label} ».`;
    }
    return '';
  };

  if (!quoting)
    return (
      <div className="flex w-full max-w-xl flex-col gap-[14px] pb-[96px] md:pb-0">
        <h1
          ref={title}
          tabIndex={-1}
          data-page-title
          className="metier-title text-[1.75rem] outline-none md:text-[2.25rem]"
        >
          Calculer un chantier
        </h1>
        <div
          role="group"
          aria-label="Que construit-on ?"
          className="-mx-[16px] flex gap-[6px] overflow-x-auto px-[16px] py-[4px] [scrollbar-width:none] md:mx-0 md:px-0"
        >
          {WORKSITE_KINDS.map((value) => (
            <Chip
              key={value}
              chosen={kind === value}
              className="px-[12px]"
              onClick={() => setKind(value)}
            >
              {WORKSITE_LABELS[value]}
            </Chip>
          ))}
        </div>
        <WorksiteArt kind={kind} size={size} />
        <div className="grid grid-cols-2 gap-[12px]">
          <Measure
            label="Longueur"
            unit="m"
            value={length}
            onChange={setLength}
          />
          <Measure
            label={WORKSITE_SIDES[kind]}
            unit="m"
            value={side}
            onChange={setSide}
          />
          {kind === 'slab' && (
            <Measure
              label="Épaisseur"
              unit="cm"
              value={thickness}
              onChange={setThickness}
            />
          )}
        </div>
        <section aria-labelledby="besoins">
          <div className="flex flex-wrap items-baseline justify-between gap-x-[8px]">
            <h2 id="besoins" className="text-[1.0625rem] font-bold">
              {ready
                ? `Il faut pour ${formatQuantity(worksiteArea(size), 'm2')}`
                : 'Tapez les dimensions'}
            </h2>
            {ready && recipe.wasteBasisPoints > 0 && (
              <span className="text-[0.9375rem] text-ink-muted">
                {String(recipe.wasteBasisPoints / 100).replace('.', ',')} % de
                casse comprise
              </span>
            )}
          </div>
          <ul aria-live="polite">
            {needs.map(({ material, quantity }) => {
              const stock = stockWords(productOf(material, products), quantity);
              return (
                <li key={material.label}>
                  <TradeRow
                    title={material.label}
                    detail={
                      <span className={stock.enough ? '' : 'text-warning-ink'}>
                        {stock.text}
                      </span>
                    }
                  >
                    {formatQuantity(quantity, material.unit)}
                  </TradeRow>
                </li>
              );
            })}
          </ul>
        </section>
        <TradeNote tone="neutral" icon="calc">
          Quantités à vérifier avec le maçon.{' '}
          {canSetRates ? (
            <Link
              href="/espace/chantiers/dosages"
              prefetch={false}
              className="underline"
            >
              Régler vos dosages
            </Link>
          ) : (
            'Le propriétaire règle les dosages.'
          )}
        </TradeNote>
        <Link
          href="/espace/factures/devis/nouveau"
          prefetch={false}
          className="flex min-h-[44px] items-center font-bold underline"
        >
          Faire un devis sans calcul
        </Link>
        <p role="alert" className="font-medium text-danger-ink empty:hidden">
          {problem}
        </p>
        <Bottom>
          <button type="button" onClick={toQuote} className={TRADE_ACTION}>
            <TradeIcon name="doc" stroke={2.6} />
            {lines.length > 0 ? 'Ajouter au devis' : 'Faire le devis'}
          </button>
        </Bottom>
      </div>
    );

  return (
    <ActionForm
      action={action}
      pending={pending}
      noValidate
      className="flex w-full max-w-xl flex-col gap-[16px] pb-[96px] md:pb-0"
    >
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="clientOperationId" value={operationId} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(
          lines.map((line) => ({
            productId: line.productId,
            label: line.label,
            unit: line.unit,
            quantity: line.quantity,
            price: typedPrice(line),
            taxRateBasisPoints:
              (line.productId &&
                byId.get(line.productId)?.taxRateBasisPoints) ||
              null,
          })),
        )}
      />
      <h1
        ref={title}
        tabIndex={-1}
        className="metier-title text-[1.75rem] outline-none md:text-[2.25rem]"
      >
        Le devis
      </h1>
      <FormMessage state={state} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="customerId" className="font-semibold">
          Client
        </label>
        <select
          id="customerId"
          name="customerId"
          value={customerId}
          onChange={(event) => {
            setCustomerId(event.currentTarget.value);
            setProblem('');
          }}
          aria-invalid={errors.customerId ? true : undefined}
          className={CONTROL}
        >
          <option value="" disabled>
            Choisissez un client
          </option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name}
              {customer.wholesale ? ', prix de gros' : ''}
            </option>
          ))}
        </select>
        {customers.length === 0 && (
          <Link
            href="/espace/clients"
            className="flex min-h-[44px] items-center font-bold underline"
          >
            Ajoutez d’abord le client
          </Link>
        )}
        {errors.customerId && (
          <p className="font-medium text-danger-ink">{errors.customerId}</p>
        )}
      </div>
      <FormField
        label="Chantier"
        name="subject"
        maxLength={120}
        autoComplete="off"
        value={subject}
        onChange={(event) => setSubject(event.currentTarget.value)}
        error={errors.subject}
      />
      <ul aria-label="Articles du devis" className="flex flex-col">
        {lines.map((line) => {
          const product = line.productId ? byId.get(line.productId) : undefined;
          const price = priceOf(line);
          return (
            <li
              key={line.key}
              className="flex flex-col gap-[6px] border-b border-line py-[10px]"
            >
              <div className="flex items-center justify-between gap-[8px]">
                <b className="min-w-0 text-[1.0625rem] leading-[1.25] break-words">
                  {line.label}
                </b>
                <button
                  type="button"
                  aria-label={`Retirer ${line.label}`}
                  onClick={() =>
                    setLines((all) => all.filter((l) => l.key !== line.key))
                  }
                  className="-my-[6px] flex size-[44px] shrink-0 items-center justify-center"
                >
                  <TradeIcon name="cross" />
                </button>
              </div>
              <div className="flex items-center gap-[8px]">
                <input
                  aria-label={`Quantité de ${line.label}`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={line.quantity}
                  onChange={(event) =>
                    change(line.key, { quantity: event.currentTarget.value })
                  }
                  className={`${CONTROL} max-w-[92px]`}
                />
                <span aria-hidden>×</span>
                <input
                  aria-label={`Prix de ${line.label}, pour un ${UNITS[line.unit].label}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Prix"
                  value={typedPrice(line)}
                  onChange={(event) =>
                    change(line.key, { price: event.currentTarget.value })
                  }
                  className={`${CONTROL} max-w-[112px]`}
                />
                <span className="ml-auto text-right font-bold tabular-nums">
                  {price === null
                    ? ''
                    : money(Math.round(price * quantityOf(line.quantity)))}
                </span>
              </div>
              <span className="text-[0.9375rem] text-ink-muted">
                {[
                  capitalized(perUnit(line.unit)),
                  line.price === null &&
                    wholesale &&
                    product?.wholesalePrice != null &&
                    'prix de gros',
                  product &&
                    stockWords(
                      product,
                      quantityOf(line.quantity),
                    ).text.toLowerCase(),
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </li>
          );
        })}
      </ul>
      {lineError && <p className="font-medium text-danger-ink">{lineError}</p>}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ajouter" className="font-semibold">
          Ajouter un article
        </label>
        <input
          id="ajouter"
          list={listId}
          value={adding}
          autoComplete="off"
          placeholder="Tapez son nom"
          onChange={(event) => addProduct(event.currentTarget.value)}
          onKeyDown={(event) => {
            // « Entrée » chooses, it does not send the quote.
            if (event.key === 'Enter') event.preventDefault();
          }}
          className={CONTROL}
        />
        <datalist id={listId}>
          {products.map((product) => (
            <option key={product.id} value={product.name} />
          ))}
        </datalist>
      </div>
      <button
        type="button"
        onClick={() => setQuoting(false)}
        className="min-h-[44px] self-start font-bold underline"
      >
        Calculer un autre ouvrage
      </button>
      <FormField
        label="Prix de la livraison (facultatif)"
        name="deliveryFee"
        inputMode="numeric"
        autoComplete="off"
        value={fee}
        onChange={(event) => setFee(event.currentTarget.value)}
      />
      <FormField
        label="Remarque (facultatif)"
        name="notes"
        maxLength={500}
        autoComplete="off"
        error={errors.notes}
      />
      <p className="flex justify-between border-t-2 border-ink pt-[4px] text-[1.3125rem] leading-[34px] font-bold">
        <span>Total</span>
        <span aria-live="polite" className="tabular-nums">
          {money(total)}
        </span>
      </p>
      <p role="alert" className="font-medium text-danger-ink empty:hidden">
        {problem}
      </p>
      <Bottom onBack={() => setQuoting(false)}>
        <button
          type="submit"
          disabled={pending}
          className={TRADE_ACTION}
          onClick={(event) => {
            const said = missing();
            setProblem(said);
            if (said) event.preventDefault();
          }}
        >
          <TradeIcon name="doc" stroke={2.6} />
          {pending ? 'Enregistrement…' : 'Enregistrer le devis'}
        </button>
      </Bottom>
    </ActionForm>
  );
}
