'use client';

import type { CustomerDto, PaymentMethod, ProductDto } from '@nagaw/shared';
import {
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { CONTROL } from '@/components/form-field';
import { Alert } from '@/components/ui/alert';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import {
  ActionBar,
  BigAmount,
  Chip,
  TRADE_ACTION,
  TradeNote,
  TradeRow,
} from '@/components/trade/parts';
import {
  LotAdvice,
  LotTags,
  type LotPick,
} from '@/components/trade/pharmacy/lot-advice';
import { ProductArt } from '@/components/trade/product-art';
import {
  DESKTOP_SEARCH,
  TradeBar,
  TradeDesktopBar,
} from '@/components/trade/trade-bar';
import { TradeIcon, type TradeIconName } from '@/components/trade/trade-icon';
import { formatQuantity, STOCK_LEVEL_LABELS } from '@/lib/catalog/labels';
import type { CartLine } from '@/lib/sales/cart';

/** What the bars of a trade show, the same on every screen of the caisse. */
export interface TradeBars {
  /** False while a ticket or the list of sales covers the products. */
  inView: boolean;
  shopName: string;
  links: { href: string; label: string }[];
  /** Messages above the products (sales refused, old copy of the shop). */
  notices?: ReactNode;
  /** Opens the sales made on this phone. */
  sales: { count: number; open: () => void };
}

const METHODS: { method: PaymentMethod; label: string; icon: TradeIconName }[] =
  [
    { method: 'cash', label: 'Espèces', icon: 'cash' },
    { method: 'mobile_money', label: 'Mobile money', icon: 'phone' },
    { method: 'card', label: 'Carte', icon: 'doc' },
    { method: 'credit', label: 'À crédit', icon: 'book' },
  ];

type Kind = 'product' | 'service' | null;

function ProductCard({
  product,
  inCart,
  money,
  onTap,
}: {
  product: ProductDto;
  inCart: CartLine[];
  money: (value: number) => string;
  onTap: () => void;
}) {
  const price = product.openPrice ? 'Prix à taper' : money(product.salePrice);
  const left =
    product.trackStock && product.stockLevel !== 'out'
      ? {
          short: `Reste ${product.stockQuantity.toLocaleString('fr')}`,
          full: `Reste ${formatQuantity(product.stockQuantity, product.unit)}`,
        }
      : null;
  const { stockLevel: level } = product;
  return (
    <button
      type="button"
      onClick={onTap}
      className={`relative flex h-full min-h-[142px] w-full flex-col justify-between gap-[4px] rounded-[18px] border-3 bg-trade-card px-[12px] py-[9px] text-left active:scale-[0.98] motion-reduce:active:scale-100 lg:min-h-[178px] ${
        inCart.length > 0
          ? 'border-trade'
          : 'border-trade-card hover:border-trade-dots'
      }`}
    >
      {/* No aria-label: the stock and the cart are read too. */}
      <span className="sr-only">Ajouter </span>
      <ProductArt
        product={product}
        className="mx-auto size-[72px] lg:size-[88px]"
      />
      <span className="flex w-full flex-col">
        <span className="line-clamp-2 text-[1rem] leading-[1.25] font-semibold break-words lg:text-[1.0625rem]">
          {product.name}
        </span>
        <span className="flex flex-wrap items-center justify-between gap-x-2">
          <span className="text-[1.125rem] leading-[1.25] font-bold lg:text-[1.25rem]">
            {price}
          </span>
          {level === 'out' ? (
            <span className="text-[0.9375rem] font-bold text-danger-ink">
              {STOCK_LEVEL_LABELS.out}
            </span>
          ) : (
            left && (
              // A phone says it when it matters, a computer always.
              <span
                className={`text-[0.9375rem] ${
                  level === 'low'
                    ? 'font-bold text-warning-ink'
                    : 'hidden text-ink-muted lg:inline'
                }`}
              >
                <span aria-hidden>{left.short}</span>
                <span className="sr-only">{left.full}</span>
              </span>
            )
          )}
        </span>
      </span>
      {inCart.length > 0 && (
        <span className="absolute top-[7px] right-[7px] flex h-[32px] min-w-[32px] items-center justify-center rounded-[12px] bg-trade px-[7px] text-[1.125rem] font-bold text-white">
          <span className="sr-only">, </span>
          {inCart.length === 1
            ? inCart[0]!.quantityText
            : `${inCart.length} lignes`}
          <span className="sr-only"> dans le panier</span>
        </span>
      )}
    </button>
  );
}

/**
 * The checkout of a trade (ADR-085): the screens of the mock-up over the
 * rules of `Checkout`, which keeps the cart, the prices and the payments.
 * A phone shows the products, then the payment; a computer shows both.
 */
export function TradeCheckout({
  noun,
  ids,
  money,
  bars,
  step,
  goTo,
  leave,
  search,
  onScan,
  onAmount,
  filters,
  products,
  cart,
  onTap,
  lines,
  picks,
  articles,
  total,
  cartPanel,
  cartRef,
  method,
  setMethod,
  cash,
  methodFields,
  customer,
  alerts,
  refusal,
  lowAfter,
  short,
  pending,
  onSubmit,
  dialogs,
}: {
  noun: string;
  ids: string;
  money: (value: number) => string;
  bars: TradeBars;
  step: 'cart' | 'pay';
  goTo: (step: 'cart' | 'pay') => void;
  leave: (href: string) => void;
  search: {
    query: string;
    setQuery: (query: string) => void;
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
    inputRef: RefObject<HTMLInputElement | null>;
  };
  onScan: () => void;
  onAmount?: () => void;
  filters: {
    kinds: boolean;
    kind: Kind;
    category: string | null;
    categories: { id: string; name: string }[];
    choose: (kind: Kind, category: string | null) => void;
  };
  products: ProductDto[];
  cart: CartLine[];
  onTap: (product: ProductDto) => void;
  lines: {
    key: string;
    title: string;
    detail: string | null;
    total: number;
    productId: string;
  }[];
  /** Which boxes to take, in a pharmacy (ADR-094). */
  picks: LotPick[];
  articles: number;
  total: number;
  /** Quantities, prices and discount: the cart, to change it. */
  cartPanel: ReactNode;
  cartRef: RefObject<HTMLHeadingElement | null>;
  method: PaymentMethod | 'split';
  setMethod: (method: PaymentMethod | 'split') => void;
  cash: {
    suggestions: number[];
    received: number | null;
    text: string;
    setText: (text: string) => void;
    change: number | null;
  };
  /** Operator of a mobile payment, or the rows of a split one. */
  methodFields: ReactNode;
  customer: {
    name: CustomerDto['name'] | null;
    required: boolean;
    fields: ReactNode;
  };
  alerts: ReactNode;
  refusal: string | null;
  lowAfter: { product: ProductDto; left: number }[];
  /** Something in the cart goes over the recorded stock. */
  short: boolean;
  pending: boolean;
  onSubmit: () => void;
  dialogs: ReactNode;
}) {
  const [sheet, setSheet] = useState<'cart' | 'customer' | null>(null);
  const [otherCash, setOtherCash] = useState(false);
  const paying = step === 'pay' && cart.length > 0;
  const count = `${articles} article${articles > 1 ? 's' : ''}`;
  const typedCash =
    cash.text.trim() !== '' &&
    !cash.suggestions.some((amount) => amount === cash.received);
  const showCashField = otherCash || typedCash;

  const chips: { key: string; label: string; kind: Kind; id: string | null }[] =
    [
      { key: 'all', label: 'Tout', kind: null, id: null },
      ...(filters.kinds
        ? ([
            { key: 'product', label: 'Produits', kind: 'product', id: null },
            { key: 'service', label: 'Services', kind: 'service', id: null },
          ] as const)
        : []),
      ...filters.categories.map(({ id, name }) => ({
        key: id,
        label: name,
        kind: filters.kind,
        id,
      })),
    ];

  const chipsRow = chips.length > 1 && (
    <div
      role="group"
      aria-label="Rayons"
      className="-mx-[16px] flex shrink-0 gap-[6px] overflow-x-auto px-[16px] [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0"
    >
      {chips.map((chip) => (
        <Chip
          key={chip.key}
          chosen={
            chip.id !== null
              ? filters.category === chip.id
              : filters.category === null && filters.kind === chip.kind
          }
          onClick={() => filters.choose(chip.kind, chip.id)}
        >
          {chip.label}
        </Chip>
      ))}
    </div>
  );

  const searchInput = (place: 'phone' | 'computer') => (
    <input
      id={`${ids}-search-${place}`}
      ref={place === 'phone' ? search.inputRef : undefined}
      type="search"
      value={search.query}
      onChange={(event) => search.setQuery(event.currentTarget.value)}
      onKeyDown={search.onKeyDown}
      aria-label={`Chercher un ${noun} à vendre`}
      placeholder={`Chercher un ${noun}`}
      autoComplete="off"
      className="min-w-0 flex-1 bg-transparent text-[1rem] outline-none placeholder:text-ink-muted"
    />
  );

  const amountButton = onAmount && (
    <button
      type="button"
      onClick={onAmount}
      aria-label="Taper un montant"
      title="Taper un montant"
      className="flex h-[48px] w-[52px] shrink-0 items-center justify-center rounded-[18px] border-2 border-ink lg:h-[44px] lg:w-auto lg:gap-[8px] lg:px-[14px] lg:text-[1rem] lg:font-bold"
    >
      <TradeIcon name="calc" />
      <span aria-hidden className="hidden lg:inline">
        Taper un montant
      </span>
    </button>
  );

  const toPay = (
    <div className="shrink-0">
      <p className="text-[1rem] leading-[1.25] font-semibold">À payer</p>
      <BigAmount>{money(total)}</BigAmount>
    </div>
  );

  const payment = (
    <>
      <div
        role="group"
        aria-label="Comment le client paie ?"
        className="grid shrink-0 grid-cols-2 gap-[10px]"
      >
        {METHODS.map(({ method: value, label, icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={method === value}
            onClick={() => setMethod(value)}
            className={`flex h-[72px] items-center justify-center gap-[8px] rounded-[18px] border-2 border-ink px-[4px] text-[1.0625rem] font-bold max-[359px]:text-[1rem] ${
              method === value ? 'bg-ink text-canvas' : 'bg-canvas text-ink'
            }`}
          >
            <TradeIcon name={icon} size={26} />
            {label}
          </button>
        ))}
      </div>
      {method !== 'split' && (
        <div className="-my-[12px] flex min-h-[44px] items-center justify-between gap-2">
          <p
            id={`${ids}-gives`}
            className="text-[1.0625rem] leading-[1.2] font-bold"
          >
            {method === 'cash' && 'Le client donne'}
          </p>
          <button
            type="button"
            onClick={() => setMethod('split')}
            className="min-h-[44px] text-[1rem] font-bold text-trade-link"
          >
            Plusieurs moyens
          </button>
        </div>
      )}
      {method === 'cash' && (
        <>
          <div
            role="group"
            aria-labelledby={`${ids}-gives`}
            className="flex shrink-0 flex-wrap gap-[6px]"
          >
            {cash.suggestions.map((amount) => (
              <Chip
                key={amount}
                chosen={cash.received === amount && !otherCash}
                className="tabular-nums"
                onClick={() => {
                  setOtherCash(false);
                  // Touched again: nothing is noted, as at the start.
                  cash.setText(
                    cash.received === amount && !otherCash
                      ? ''
                      : String(amount),
                  );
                }}
              >
                {/* « 10 000 » : the sign is in the amount above. */}
                {money(amount).replace(/\u00a0F$/, '')}
              </Chip>
            ))}
            <Chip
              chosen={showCashField}
              onClick={() => {
                setOtherCash(!showCashField);
                cash.setText('');
              }}
            >
              Autre
            </Chip>
          </div>
          {showCashField && (
            <input
              aria-label="Somme donnée par le client"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              value={cash.text}
              onChange={(event) => cash.setText(event.currentTarget.value)}
              className={CONTROL}
            />
          )}
          {/* Present before it fills, so that screen readers speak it. */}
          <div aria-live="polite" className="empty:hidden">
            {cash.change !== null && (
              <div className="rounded-[18px] bg-sales-soft px-[16px] py-[14px] text-sales-ink">
                <p className="text-[1.0625rem] leading-[1.25] font-bold">
                  Monnaie à rendre
                </p>
                <p className="metier-title text-[2.875rem]">
                  {money(cash.change)}
                </p>
              </div>
            )}
          </div>
        </>
      )}
      {methodFields}
    </>
  );

  const customerRow = (
    <button
      type="button"
      onClick={() => setSheet('customer')}
      className="block w-full"
    >
      <TradeRow
        title={customer.name ?? 'Client'}
        detail={
          customer.name
            ? customer.required
              ? 'Paiera plus tard'
              : 'Client de cette vente'
            : 'Facultatif, obligatoire à crédit'
        }
      >
        <span className="text-trade-link">
          {customer.name ? 'Changer' : 'Choisir'}
        </span>
      </TradeRow>
    </button>
  );

  const messages = (
    <div className="flex flex-col gap-[14px] empty:hidden">
      {alerts}
      {refusal && <Alert tone="error">{refusal}</Alert>}
    </div>
  );

  const sell = (label: ReactNode, className: string) => (
    <button
      type="button"
      onClick={onSubmit}
      disabled={pending || cart.length === 0 || refusal !== null}
      className={className}
    >
      {pending ? 'Enregistrement…' : short ? 'Vendre quand même' : label}
    </button>
  );

  return (
    <>
      <TradeBar
        heading
        className="lg:hidden"
        title={paying ? 'Paiement' : 'Caisse'}
        back={{
          onClick: () => (paying ? goTo('cart') : leave('/espace')),
        }}
        tools={{ onClick: () => leave('/espace') }}
      />
      <TradeDesktopBar
        className="hidden lg:flex"
        shopName={bars.shopName}
        links={bars.links}
        current="/caisse"
        onNavigate={leave}
        search={
          <div className={DESKTOP_SEARCH}>
            <TradeIcon name="search" size={20} />
            {searchInput('computer')}
          </div>
        }
      />
      <main
        // Kept under a ticket, hidden: the page has one « contenu ».
        id={bars.inView ? 'contenu' : undefined}
        className="flex flex-1 flex-col lg:flex-row"
      >
        <section
          aria-label="Ce que vous vendez"
          className={`min-w-0 flex-1 flex-col gap-[14px] px-[16px] pt-[14px] lg:flex lg:gap-[16px] lg:px-[24px] lg:pt-[20px] lg:pb-[24px] ${
            paying ? 'hidden' : 'flex'
          } ${cart.length > 0 ? 'pb-[calc(150px+env(safe-area-inset-bottom))]' : 'pb-[24px]'}`}
        >
          {bars.notices}
          <div className="flex shrink-0 gap-[8px] lg:hidden">
            <div className="flex h-[48px] min-w-0 flex-1 items-center gap-[10px] rounded-[18px] border-2 border-ink px-[14px] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-trade">
              <TradeIcon name="search" size={22} />
              {searchInput('phone')}
            </div>
            {amountButton}
            <button
              type="button"
              onClick={onScan}
              aria-label="Scanner un produit avec la caméra"
              className="flex h-[48px] w-[52px] shrink-0 items-center justify-center rounded-[18px] bg-ink text-canvas"
            >
              <TradeIcon name="scan" />
            </button>
          </div>
          <div className="lg:hidden">{chipsRow}</div>
          <div className="hidden flex-wrap items-center gap-[12px] lg:flex">
            <h1 className="metier-title mr-[16px] text-[2.25rem]">Caisse</h1>
            <div className="min-w-0 flex-1">{chipsRow}</div>
            {amountButton}
            <button
              type="button"
              onClick={onScan}
              className="flex h-[44px] items-center gap-[8px] rounded-[18px] border-2 border-ink px-[14px] text-[1rem] font-bold"
            >
              <TradeIcon name="scan" size={22} />
              Scanner
            </button>
          </div>
          {products.length === 0 ? (
            <p className="text-ink-muted">Aucun {noun} ne correspond.</p>
          ) : (
            <ul
              aria-label="Produits à vendre"
              className="grid grid-cols-2 gap-[10px] sm:grid-cols-3 lg:gap-[12px] xl:grid-cols-4 2xl:grid-cols-5"
            >
              {products.map((product) => (
                <li key={product.id}>
                  <ProductCard
                    product={product}
                    inCart={cart.filter(
                      (line) => line.productId === product.id,
                    )}
                    money={money}
                    onTap={() => onTap(product)}
                  />
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={bars.sales.open}
            className="min-h-[44px] self-start text-[1rem] font-bold text-trade-link"
          >
            Ventes de ce téléphone ({bars.sales.count})
          </button>
          {lowAfter.length > 0 && (
            <div className="mt-auto hidden lg:block">
              <TradeNote tone="warning" icon="cart">
                {lowAfter
                  .slice(0, 2)
                  .map(
                    ({ product, left }) =>
                      `${product.name} : il restera ${formatQuantity(left, product.unit)} après cette vente.`,
                  )
                  .join(' ')}
              </TradeNote>
            </div>
          )}
        </section>

        <aside
          aria-label="Panier et paiement"
          className={`flex-col gap-[14px] px-[16px] pt-[14px] lg:sticky lg:top-[74px] lg:flex lg:h-[calc(100dvh-74px)] lg:w-[380px] lg:shrink-0 lg:overflow-y-auto lg:border-l-3 lg:border-ink lg:px-[24px] lg:pt-[20px] lg:pb-0 ${
            paying
              ? 'flex pb-[calc(110px+env(safe-area-inset-bottom))]'
              : 'hidden'
          }`}
        >
          <h2
            ref={cartRef}
            tabIndex={-1}
            className="sr-only focus:outline-none lg:not-sr-only"
          >
            <span className="metier-title text-[1.6875rem]">
              <span className="lg:hidden">Paiement</span>
              <span className="hidden lg:inline">Panier</span>
            </span>
          </h2>
          {/* A phone reads the amount first; a computer, the lines. */}
          <div className="lg:hidden">
            {toPay}
            <button
              type="button"
              onClick={() => setSheet('cart')}
              className="-mt-[9px] -mb-[12px] flex min-h-[44px] w-full items-center justify-between text-[1rem] text-ink-muted"
            >
              {count}
              <span className="font-bold text-trade-link">
                Modifier le panier
              </span>
            </button>
          </div>
          {cart.length === 0 ? (
            <p className="text-[1rem] text-ink-muted">
              Touchez un {noun} pour l’ajouter.
            </p>
          ) : (
            <>
              <div className="hidden lg:block">
                <ul aria-label="Articles du panier">
                  {lines.map((line) => (
                    <li key={line.key}>
                      <button
                        type="button"
                        onClick={() => setSheet('cart')}
                        className="block w-full"
                      >
                        <TradeRow title={line.title} detail={line.detail}>
                          <span className="flex flex-col items-end gap-[3px]">
                            {money(line.total)}
                            <LotTags
                              pick={picks.find(
                                (pick) => pick.productId === line.productId,
                              )}
                            />
                          </span>
                        </TradeRow>
                        <span className="sr-only">, modifier</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {customerRow}
              </div>
              <LotAdvice picks={picks} />
              <div className="mt-auto hidden lg:block">{toPay}</div>
              {payment}
              <div className="lg:hidden">{customerRow}</div>
              {messages}
              <div className="sticky bottom-0 hidden bg-canvas pb-[24px] lg:block">
                {sell(
                  `Encaisser ${money(total)}`,
                  'flex h-[62px] w-full items-center justify-center rounded-[18px] bg-gold text-[1.3125rem] font-bold text-night hover:bg-gold-strong disabled:cursor-not-allowed disabled:opacity-60',
                )}
              </div>
            </>
          )}
        </aside>
      </main>

      {cart.length > 0 && !paying && (
        <ActionBar>
          <button
            type="button"
            onClick={() => setSheet('cart')}
            className="-mt-[12px] flex h-[44px] w-full items-center justify-between text-[1rem] font-semibold"
          >
            {count} dans le panier
            <span className="font-bold text-trade-link">Modifier</span>
          </button>
          <button
            type="button"
            onClick={() => goTo('pay')}
            className={TRADE_ACTION}
          >
            Encaisser {money(total)}
          </button>
        </ActionBar>
      )}
      {paying && (
        <ActionBar>
          {sell(
            <>
              <TradeIcon name="ok" stroke={2.6} />
              Valider la vente
            </>,
            TRADE_ACTION,
          )}
        </ActionBar>
      )}

      <BottomSheet
        open={sheet === 'cart' && cart.length > 0}
        title="Votre panier"
        onClose={() => setSheet(null)}
      >
        {cartPanel}
      </BottomSheet>
      <BottomSheet
        open={sheet === 'customer'}
        title="Client"
        onClose={() => setSheet(null)}
      >
        {customer.fields}
        <button
          type="button"
          onClick={() => setSheet(null)}
          className={TRADE_ACTION}
        >
          C’est bon
        </button>
      </BottomSheet>
      {dialogs}
    </>
  );
}
