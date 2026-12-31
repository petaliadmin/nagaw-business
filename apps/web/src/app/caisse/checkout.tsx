'use client';

import {
  canonicalBarcode,
  displayPriceOf,
  formatAmount,
  MOBILE_MONEY_PROVIDERS,
  parseAmount,
  PAYMENT_METHODS,
  sellingOptionsOf,
  perUnit,
  UNITS,
  type CreateSaleInput,
  type CustomerDto,
  type MobileMoneyProvider,
  type PaymentMethod,
  type ProductDto,
  type SaleLotDto,
  type SellingOption,
} from '@nagaw/shared';
import {
  ArrowLeft,
  Banknote,
  Calculator,
  ChevronRight,
  CircleCheck,
  CreditCard,
  HandCoins,
  LayoutGrid,
  Minus,
  Package,
  Percent,
  Plus,
  Search,
  ShoppingCart,
  Smartphone,
  Split,
  Tag,
  Trash2,
  Wallet,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
  type KeyboardEvent,
} from 'react';
import { CONTROL } from '@/components/form-field';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { ProductTile } from '@/components/catalog/product-tile';
import { Alert } from '@/components/ui/alert';
import { buttonClasses } from '@/components/ui/button-styles';
import { formatQuantity, STOCK_LEVEL_LABELS } from '@/lib/catalog/labels';
import { correctionProblem } from '@/lib/offline/local-stock';
import {
  lineKey,
  lineLabel,
  missingPrice,
  negotiationProblem,
  parseFrancs,
  parseQuantity,
  priceCart,
  quantityError,
  quantityForAmount,
  quantityText,
  totalsOf,
  wantedStock,
  type CartLine,
  type NegotiationRules,
  type PricedLine,
} from '@/lib/sales/cart';
import {
  BarcodeScanner,
  type ScanOutcome,
} from '@/components/sales/barcode-scanner';
import { OperatorLogo } from '@/components/sales/operator-logo';
import { findByCode } from '@/lib/sales/barcode';
import { SaleSteps } from './sale-steps';
import { tradeMoney } from '@/components/trade/money';
import { picksOf } from '@/components/trade/pharmacy/lot-advice';
import { TradeCheckout, type TradeBars } from './trade-checkout';
import {
  NewProductSheet,
  type CreateProductResult,
  type NewProductValues,
} from './new-product-sheet';
import { cashSuggestions } from '@/lib/sales/cash';
import { PAYMENT_LABELS, PROVIDER_LABELS } from '@/lib/sales/labels';

const METHOD_ICONS: Record<PaymentMethod, LucideIcon> = {
  cash: Banknote,
  mobile_money: Smartphone,
  card: CreditCard,
  credit: HandCoins,
};

interface SplitRow {
  method: PaymentMethod;
  amountText: string;
  provider: MobileMoneyProvider | null;
}

/** « kg », « Sac de 50 kg », « g ». */
const optionName = (product: ProductDto, option: SellingOption) =>
  option.label ?? UNITS[product.unit].label;

/** « 650 F le kg », « 30 000 F », « 0,65 F le g » shown as « 650 F le kg ». */
/**
 * Roles of the checkout (DESIGN.md, « La caisse », ADR-063): what is chosen
 * is outlined in ink on white; the button that sells is filled with ink, so
 * a choice never looks like it. Green is for the money (prices, total, the
 * steps), red for what removes. Section headers are plain: a title and its
 * icon, no coloured band.
 */
const CHOSEN = 'border-ink bg-canvas text-ink';
const NOT_CHOSEN = 'border-transparent bg-surface text-ink hover:border-line';
/** The chosen way to pay: green, as the money it brings in (owner, 2026-11-23). */
const PAY_CHOSEN = 'border-sales-strong bg-sales-soft text-sales-ink';
/** Header of a section: products, cart, payment. */
const SECTION_HEAD = 'flex min-h-12 items-center justify-between gap-3';
const HEAD_BADGE =
  'flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-ink';

function optionPrice(
  product: ProductDto,
  option: SellingOption,
  money: (value: number) => string,
): string {
  if (option.price !== null) return money(option.price);
  // Priced by weight or length: the price of the stock unit says more
  // than a fraction of a franc.
  const one = displayPriceOf(option, product.salePrice);
  return option.factor < 1
    ? `${money(product.salePrice)} ${perUnit(product.unit)}`
    : money(one);
}

/**
 * Which unit to sell (ADR-038): « Kilo », « Gramme », « Sac de 50 kg ».
 * A native modal dialog: the focus stays inside, Escape closes it.
 */
function UnitPicker({
  product,
  money,
  onPick,
  onClose,
}: {
  product: ProductDto;
  money: (value: number) => string;
  onPick: (option: SellingOption) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl bg-surface p-0 text-ink shadow-xl backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 id={titleId} className="text-xl font-bold">
            {product.name} : vendre en…
          </h2>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Fermer"
            className="flex size-12 shrink-0 items-center justify-center rounded-xl hover:bg-surface-muted"
          >
            <X aria-hidden className="size-6" />
          </button>
        </div>
        <ul className="flex flex-col gap-2">
          {sellingOptionsOf(product).map((option) => (
            <li key={option.key}>
              <button
                type="button"
                onClick={() => {
                  onPick(option);
                  ref.current?.close();
                }}
                className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border-2 border-line-strong bg-surface px-4 text-left text-lg font-bold hover:border-sales"
              >
                <span>{optionName(product, option)}</span>
                <span className="tabular-nums text-sales-ink">
                  {optionPrice(product, option, money)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}

/**
 * An amount to type (ADR-069): « Taper un montant » (with what was sold),
 * or the price of a product whose price changes at each sale.
 */
function AmountSheet({
  title,
  amountLabel,
  initialAmount = '',
  askWhat = false,
  onDone,
  onClose,
}: {
  title: string;
  amountLabel: string;
  initialAmount?: string;
  /** « Pour quoi ? »: the words of the ticket line. */
  askWhat?: boolean;
  onDone: (amount: number, what: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const ids = useId();
  const [amountText, setAmountText] = useState(initialAmount);
  const [what, setWhat] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  function done() {
    const amount = parseFrancs(amountText);
    if (!Number.isFinite(amount) || amount <= 0)
      return setProblem('Tapez un montant en chiffres, par exemple 1500.');
    onDone(amount, what.trim());
    ref.current?.close();
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${ids}-title`}
      onClose={onClose}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl bg-surface p-0 text-ink shadow-xl backdrop:bg-black/50"
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          done();
        }}
        className="flex flex-col gap-3 p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id={`${ids}-title`} className="text-xl font-bold">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label="Fermer"
            className="flex size-12 shrink-0 items-center justify-center rounded-xl hover:bg-surface-muted"
          >
            <X aria-hidden className="size-6" />
          </button>
        </div>
        <label htmlFor={`${ids}-amount`} className="font-semibold">
          {amountLabel}
        </label>
        <input
          id={`${ids}-amount`}
          inputMode="numeric"
          autoComplete="off"
          // The sheet opens for this one field: the keypad comes at once.
          autoFocus
          value={amountText}
          onChange={(event) => setAmountText(event.currentTarget.value)}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${ids}-problem` : undefined}
          className={`${CONTROL} text-2xl font-extrabold tabular-nums`}
        />
        {problem && (
          <p id={`${ids}-problem`} className="font-medium text-danger-ink">
            {problem}
          </p>
        )}
        {askWhat && (
          <>
            <label htmlFor={`${ids}-what`} className="font-semibold">
              Pour quoi ? <span className="font-normal">(facultatif)</span>
            </label>
            <input
              id={`${ids}-what`}
              value={what}
              maxLength={120}
              onChange={(event) => setWhat(event.currentTarget.value)}
              aria-describedby={`${ids}-what-hint`}
              className={CONTROL}
            />
            <p id={`${ids}-what-hint`} className="text-ink-muted">
              Ce mot s’écrit sur le ticket, par exemple « pain ». Rien d’écrit :
              « Vente au montant ».
            </p>
          </>
        )}
        <button type="submit" className={buttonClasses('primary')}>
          <Plus aria-hidden className="size-5" />
          {askWhat ? 'Ajouter au panier' : `Garder ce prix`}
        </button>
      </form>
    </dialog>
  );
}

/**
 * The price agreed with the customer for one line (ADR-038): typed as the
 * amount of the line, or as « for this amount » when the unit takes
 * decimals (the quantity is then worked out).
 */
function PriceEditor({
  priced,
  listTotal,
  money,
  onAgree,
  onAmount,
}: {
  priced: PricedLine;
  listTotal: number;
  money: (value: number) => string;
  onAgree: (agreedText: string) => void;
  onAmount: (quantity: number, amount: number) => void;
}) {
  const ids = useId();
  const [text, setText] = useState(priced.line.agreedText);
  const [problem, setProblem] = useState<string | null>(null);
  const forAmount = priced.option.allowsDecimals;

  function read(): number | null {
    const amount = parseFrancs(text);
    if (!Number.isFinite(amount) || amount <= 0) {
      setProblem('Tapez un montant en chiffres, par exemple 28000.');
      return null;
    }
    setProblem(null);
    return amount;
  }

  return (
    <details
      open={priced.agreedTotal !== null || undefined}
      // Closed, a discreet link: the cart stays short. Open, its panel.
      className="rounded-xl open:bg-surface-muted open:p-3"
    >
      <summary className="inline-flex min-h-12 cursor-pointer list-none items-center gap-2 font-semibold text-brand-ink underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
        <Tag aria-hidden className="size-5" />
        Changer le prix
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        <label htmlFor={`${ids}-amount`} className="font-semibold">
          Le client paie pour cette ligne (prix affiché : {money(listTotal)})
        </label>
        <input
          id={`${ids}-amount`}
          inputMode="numeric"
          value={text}
          onChange={(event) => setText(event.currentTarget.value)}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${ids}-problem` : undefined}
          className={CONTROL}
        />
        {problem && (
          <p id={`${ids}-problem`} className="font-medium text-danger-ink">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              const amount = read();
              if (amount !== null) onAgree(String(amount));
            }}
            className={buttonClasses('primary')}
          >
            Appliquer ce prix
          </button>
          {forAmount && (
            <button
              type="button"
              onClick={() => {
                const amount = read();
                if (amount === null) return;
                const quantity = quantityForAmount(
                  priced.option,
                  priced.product.salePrice,
                  amount,
                );
                if (quantity === null)
                  return setProblem('Montant trop petit pour cette unité.');
                onAmount(quantity, amount);
              }}
              className={buttonClasses('secondary')}
            >
              Servir pour ce montant
            </button>
          )}
          {priced.agreedTotal !== null && (
            <button
              type="button"
              onClick={() => {
                setText('');
                setProblem(null);
                onAgree('');
              }}
              className={buttonClasses('secondary')}
            >
              Remettre le prix affiché
            </button>
          )}
        </div>
        {forAmount && (
          <p className="text-ink-muted">
            « Servir pour ce montant » calcule la quantité à peser ou à mesurer.
          </p>
        )}
      </div>
    </details>
  );
}

function MethodButton({
  method,
  selected,
  onSelect,
}: {
  method: PaymentMethod;
  selected: boolean;
  onSelect: () => void;
}) {
  const Icon = METHOD_ICONS[method];
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className="flex min-h-24 flex-col items-center gap-2 rounded-2xl px-1 py-1 text-center text-base leading-tight font-bold"
    >
      <span
        aria-hidden
        className={`relative flex size-14 items-center justify-center rounded-full border-2 ${
          selected ? PAY_CHOSEN : 'border-transparent bg-canvas text-ink-muted'
        }`}
      >
        <Icon className="size-6" />
        {selected && (
          <CircleCheck className="absolute -right-1 -bottom-1 size-5 rounded-full bg-canvas text-sales-strong" />
        )}
      </span>
      <span className={selected ? 'text-sales-ink' : undefined}>
        {PAYMENT_LABELS[method]}
      </span>
    </button>
  );
}

function ProviderPicker({
  value,
  onChange,
  label,
}: {
  value: MobileMoneyProvider | null;
  onChange: (provider: MobileMoneyProvider) => void;
  label: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-base font-semibold">{label}</legend>
      {/* Two per row whatever the width: in the narrow cart column, four
          squeezed the names letter by letter. Logo above the name. */}
      <div className="grid grid-cols-2 gap-2">
        {MOBILE_MONEY_PROVIDERS.map((provider) => {
          const selected = value === provider;
          return (
            <button
              key={provider}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(provider)}
              className={`relative flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border-2 px-2 py-3 text-center text-base leading-tight font-bold ${
                selected ? PAY_CHOSEN : NOT_CHOSEN
              }`}
            >
              {selected && (
                <CircleCheck
                  aria-hidden
                  className="absolute top-2 right-2 size-5 text-sales-strong"
                />
              )}
              <OperatorLogo provider={provider} className="size-10" />
              {PROVIDER_LABELS[provider]}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** What the seller may do about the stock at the counter (ADR-036). */
export interface StockRights {
  canCorrect: boolean;
  /** Owner or manager: not limited by the shop's correction cap. */
  manager: boolean;
  /** Largest change a seller may make (0: none). */
  max: number;
}

/**
 * Shown under a cart line that asks for more than the recorded stock: the
 * seller is warned and, when allowed, corrects the stock with what is
 * really on the shelf before selling.
 */
function StockWarning({
  product,
  wanted,
  rights,
  onCorrect,
}: {
  product: ProductDto;
  wanted: number;
  rights: StockRights;
  onCorrect: (counted: number, reason: string) => Promise<string | null>;
}) {
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [countedText, setCountedText] = useState('');
  const [reason, setReason] = useState('Recompté en rayon');
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const known = Math.max(product.stockQuantity, 0);

  function save() {
    const counted = parseQuantity(countedText);
    if (!(counted >= 0))
      return setProblem('Tapez le nombre compté, par exemple 12.');
    if (!UNITS[product.unit].decimals && !Number.isInteger(counted))
      return setProblem('Tapez un nombre entier, sans virgule.');
    if (!reason.trim()) return setProblem('Dites pourquoi le stock change.');
    const refused = correctionProblem(
      Math.round((counted - product.stockQuantity) * 1000) / 1000,
      rights,
    );
    if (refused) return setProblem(refused);
    setProblem(null);
    startTransition(async () => {
      const failure = await onCorrect(counted, reason.trim().slice(0, 500));
      if (failure) setProblem(failure);
      else setOpen(false);
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border-l-4 border-warning bg-warning-soft p-3 text-warning-ink">
      <p className="font-semibold">
        Stock insuffisant : {formatQuantity(wanted, product.unit)} dans le
        panier, {formatQuantity(known, product.unit)} en stock.
      </p>
      {!rights.canCorrect ? (
        <p>La vente sera signalée au gérant.</p>
      ) : !open ? (
        <button
          type="button"
          onClick={() => {
            setCountedText('');
            setOpen(true);
          }}
          className={`${buttonClasses('secondary')} self-start`}
        >
          Corriger le stock
        </button>
      ) : (
        <div className="flex flex-col gap-2 text-ink">
          <label htmlFor={`${ids}-counted`} className="font-semibold">
            Combien y en a-t-il vraiment en rayon ? ({UNITS[product.unit].label}
            )
          </label>
          <input
            id={`${ids}-counted`}
            inputMode="decimal"
            value={countedText}
            onChange={(event) => setCountedText(event.currentTarget.value)}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${ids}-problem` : undefined}
            className={CONTROL}
          />
          <label htmlFor={`${ids}-reason`} className="font-semibold">
            Pourquoi ?
          </label>
          <input
            id={`${ids}-reason`}
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.currentTarget.value)}
            className={CONTROL}
          />
          {problem && (
            <p id={`${ids}-problem`} className="font-medium text-danger-ink">
              {problem}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={save}
              disabled={pending}
              className={buttonClasses('primary')}
            >
              {pending ? 'Enregistrement…' : 'Enregistrer le stock'}
            </button>
            <button
              type="button"
              onClick={() => {
                setProblem(null);
                setOpen(false);
              }}
              className={buttonClasses('secondary')}
            >
              Annuler
            </button>
          </div>
          <p className="text-ink-muted">
            Le gérant est prévenu de chaque correction.
          </p>
        </div>
      )}
    </div>
  );
}

/** What the checkout hands over once the seller confirms the sale. */
export interface SaleDraft {
  customer: CustomerDto | null;
  lines: (PricedLine & { lineTotal: number; listTotal: number })[];
  totals: ReturnType<typeof totalsOf>;
  payments: CreateSaleInput['payments'];
  cashReceived: number | null;
}

/** What a barcode reader types: a GTIN, 8 to 14 digits (ADR-078). */
const READER_CODE = /^\d{8,14}$/;

/**
 * The checkout screen (Phase 10). It knows nothing of the network: the
 * offline checkout (/caisse) records the sale on the device and sends it
 * when it can (ADR-053).
 */
export function Checkout({
  noun,
  currency,
  products,
  customers: initialCustomers,
  stockRights,
  negotiation,
  onRecord,
  onCreateCustomer,
  onCorrectStock,
  canAddProducts = false,
  onCreateProduct,
  scanRequests = 0,
  trade,
}: {
  /** The shop chose its trade: its screens, with the same rules (ADR-085). */
  trade?: TradeBars & {
    /** Leaves the checkout; the cart in progress would be lost. */
    onLeave: (href: string, hasCart: boolean) => void;
    /** Told each time a cart starts or ends. */
    onCart: (inProgress: boolean) => void;
    /** The lots of a pharmacy, and its day (ADR-094). */
    lots?: SaleLotDto[];
    today?: string;
  };
  /**
   * Whether this person adds a product for a code nobody has (ADR-078):
   * the owner and the managers, like in the catalogue.
   */
  canAddProducts?: boolean;
  onCreateProduct?: (values: NewProductValues) => Promise<CreateProductResult>;
  /** What the shop sells, in its sentences: « produit », « service ». */
  noun: string;
  /** Goes up each time « Scanner » is touched in the header (ADR-068). */
  scanRequests?: number;
  currency: string;
  products: ProductDto[];
  customers: CustomerDto[];
  stockRights: StockRights;
  negotiation: NegotiationRules;
  /** Resolves with an error message, or nothing once recorded. */
  onCorrectStock: (
    product: ProductDto,
    counted: number,
    reason: string,
  ) => Promise<string | null>;
  /** Resolves with an error message, or nothing once recorded. */
  onRecord: (draft: SaleDraft) => Promise<string | null>;
  onCreateCustomer: (values: {
    name: string;
    phone: string;
  }) => Promise<
    { ok: true; customer: CustomerDto } | { ok: false; message: string }
  >;
}) {
  const ids = useId();
  const money = (value: number) => formatAmount(value, currency);
  const [confirm, confirmDialog] = useConfirm();

  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  // The product whose unit is being chosen (ADR-038).
  const [choosing, setChoosing] = useState<ProductDto | null>(null);
  // An amount being typed (ADR-069): « Taper un montant », or the price
  // of a line whose price is typed at each sale.
  const [typing, setTyping] = useState<
    | { kind: 'amount' }
    | { kind: 'price'; key: string; product: ProductDto; initial: string }
    | null
  >(null);
  // The camera scanner opens at each touch of « Scanner » (ADR-068).
  const [scanning, setScanning] = useState(false);
  const [scansSeen, setScansSeen] = useState(scanRequests);
  if (scanRequests !== scansSeen) {
    setScansSeen(scanRequests);
    setScanning(true);
  }
  // A code no product has, being added as a new product (ADR-078).
  const [newCode, setNewCode] = useState<string | null>(null);
  const canAdd = canAddProducts && onCreateProduct !== undefined;
  const [step, setStep] = useState<'cart' | 'pay'>('cart');
  const [discountText, setDiscountText] = useState('');
  const [method, setMethod] = useState<PaymentMethod | 'split'>('cash');
  const [provider, setProvider] = useState<MobileMoneyProvider | null>(null);
  const [reference, setReference] = useState('');
  const [cashText, setCashText] = useState('');
  const [split, setSplit] = useState<SplitRow[]>([
    { method: 'cash', amountText: '', provider: null },
    { method: 'mobile_money', amountText: '', provider: null },
  ]);
  const [customers, setCustomers] = useState(initialCustomers);
  const [customerId, setCustomerId] = useState('');
  const [newCustomer, setNewCustomer] = useState<{
    name: string;
    phone: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Spoken after each tap on a product: on phones the cart is out of view.
  const [announcement, setAnnouncement] = useState('');
  // Where the focus goes once the step has changed: the button that was
  // pressed disappears with it (WCAG 2.4.3).
  const cartTitleRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const focusAfterStep = useRef(false);
  const isTrade = trade !== undefined;
  useEffect(() => {
    if (!focusAfterStep.current) return;
    focusAfterStep.current = false;
    // The page starts at its top: the amount is read before anything.
    if (isTrade) window.scrollTo(0, 0);
    (step === 'pay' ? cartTitleRef : searchRef).current?.focus({
      preventScroll: isTrade,
    });
  }, [step, isTrade]);
  const inProgress = cart.length > 0;
  const onCart = trade?.onCart;
  useEffect(() => {
    onCart?.(inProgress);
  }, [inProgress, onCart]);
  function goTo(next: 'cart' | 'pay') {
    focusAfterStep.current = true;
    setStep(next);
  }

  const byId = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  // « Vente au montant » is behind « Taper un montant », not a tile.
  const amountProduct = products.find((p) => p.systemRole === 'open_sale');
  const sellable = useMemo(
    () => products.filter((p) => p.systemRole === null),
    [products],
  );
  // Products or services, when the shop sells both (ADR-045).
  const bothKinds =
    sellable.some((p) => p.kind === 'product') &&
    sellable.some((p) => p.kind === 'service');
  const [kind, setKind] = useState<'product' | 'service' | null>(null);
  const ofKind = useMemo(
    () => (kind ? sellable.filter((p) => p.kind === kind) : sellable),
    [sellable, kind],
  );
  // Categories of the products, to sell from a shelf in one tap.
  const [category, setCategory] = useState<string | null>(null);
  const categories = useMemo(() => {
    const found = new Map<string, string>();
    for (const p of ofKind)
      if (p.category) found.set(p.category.id, p.category.name);
    return [...found].map(([id, name]) => ({ id, name }));
  }, [ofKind]);
  const showCategories =
    categories.length > 1 ||
    (categories.length === 1 && ofKind.some((p) => !p.category));
  const visible = useMemo(() => {
    const text = query.trim().toLowerCase();
    const shelf = category
      ? ofKind.filter((p) => p.category?.id === category)
      : ofKind;
    if (!text) return shelf;
    // A search looks everywhere: the seller may not know the shelf.
    return sellable.filter(
      (p) =>
        p.name.toLowerCase().includes(text) ||
        p.barcode === query.trim() ||
        p.units.some((u) => u.barcode === query.trim()),
    );
  }, [sellable, ofKind, query, category]);

  const lines = priceCart(cart, byId);
  const linesValid = lines.every(
    ({ option, quantity }) => quantityError(option, quantity) === null,
  );
  // Stock asked per product, all units together (« 1 sac + 3 kg »).
  const wanted = wantedStock(lines);
  const shortages = [...wanted].flatMap(([productId, quantity]) => {
    const product = byId.get(productId);
    return product?.trackStock && quantity > product.stockQuantity
      ? [{ product, wanted: quantity }]
      : [];
  });
  const discount =
    discountText.trim() === '' ? 0 : parseAmount(discountText, currency);
  const totals = totalsOf(lines, discount ?? 0);
  const agreedInvalid = cart.some(
    (line) =>
      line.agreedText.trim() !== '' &&
      !Number.isFinite(parseFrancs(line.agreedText)),
  );
  const refusal = negotiationProblem(lines, totals, negotiation, currency);
  const unpriced = missingPrice(lines);

  function updateLine(key: string, change: Partial<CartLine>) {
    setCart((current) =>
      current.map((l) => (lineKey(l) === key ? { ...l, ...change } : l)),
    );
  }

  /** A line of its own, for a price or an amount typed (ADR-069). */
  function addTyped(
    product: ProductDto,
    option: SellingOption,
    agreedText: string,
    label?: string,
  ): string {
    const line: CartLine = {
      productId: product.id,
      optionKey: option.key,
      quantityText: '1',
      agreedText,
      entry: crypto.randomUUID(),
      ...(label ? { label } : {}),
    };
    setCart((current) => [...current, line]);
    return lineKey(line);
  }

  function add(product: ProductDto, option: SellingOption) {
    setError(null);
    if (product.openPrice) {
      const key = addTyped(product, option, '');
      setAnnouncement(`${product.name} ajouté. Tapez son prix.`);
      setTyping({ kind: 'price', key, product, initial: '' });
      return;
    }
    const key = lineKey({ productId: product.id, optionKey: option.key });
    const existing = cart.find((line) => lineKey(line) === key);
    const before = existing ? parseQuantity(existing.quantityText) : 0;
    const count = (Number.isFinite(before) ? before : 0) + 1;
    const unitName = optionName(product, option);
    setAnnouncement(
      `${product.name} ajouté. ${quantityText(count)}${option.key === 'stock' ? '' : ` ${unitName}`} dans le panier.` +
        (product.trackStock &&
        (wanted.get(product.id) ?? 0) + option.factor > product.stockQuantity
          ? ' Attention : stock insuffisant.'
          : ''),
    );
    setCart((current) => {
      const found = current.find((line) => lineKey(line) === key);
      if (!found)
        return [
          ...current,
          {
            productId: product.id,
            optionKey: option.key,
            quantityText: '1',
            agreedText: '',
          },
        ];
      const value = parseQuantity(found.quantityText);
      return current.map((line) =>
        line === found
          ? {
              ...line,
              quantityText: quantityText(
                (Number.isFinite(value) ? value : 0) + 1,
              ),
            }
          : line,
      );
    });
  }
  /**
   * A code read by the camera or a reader: its product goes straight into
   * the cart, in the unit the code names (ADR-068).
   */
  function addByCode(code: string): ScanOutcome {
    const match = findByCode(products, code);
    if (!match)
      return canAdd
        ? {
            ok: false,
            message: `Code ${code} inconnu : aucun ${noun} n’a ce code.`,
            action: {
              label: 'Ajouter ce produit',
              run: () => {
                setScanning(false);
                setNewCode(canonicalBarcode(code));
              },
            },
          }
        : {
            ok: false,
            message: `Code ${code} inconnu : aucun ${noun} n’a ce code. Demandez au gérant de l’ajouter.`,
          };
    const { product, option } = match;
    const unit =
      option.key === 'stock' ? '' : ` (${optionName(product, option)})`;
    // Never twice in the cart: a code read again (the camera sees a box
    // several times) changes nothing. The quantity is changed in the cart.
    if (
      cart.some(
        (line) =>
          line.productId === product.id && line.optionKey === option.key,
      )
    ) {
      return {
        ok: true,
        message: `${product.name}${unit} est déjà dans le panier. Changez la quantité dans le panier.`,
      };
    }
    setError(null);
    if (product.openPrice) {
      // The current price, without asking: the seller changes it in the
      // cart if needed. Without a price, the cart asks for it.
      const price = displayPriceOf(option, product.salePrice);
      addTyped(product, option, price > 0 ? String(price) : '');
    } else {
      add(product, option);
    }
    return { ok: true, message: `${product.name}${unit} ajouté au panier.` };
  }

  /** « Entrée » in the search: a reader ends each code with it. */
  function searchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return;
    if (!findByCode(products, query)) {
      // A reader's code that no product has (ADR-078):
      // digits only, typed in one go. Words stay a search.
      if (!canAdd || !READER_CODE.test(query.trim())) return;
      event.preventDefault();
      setNewCode(canonicalBarcode(query));
      setQuery('');
      return;
    }
    event.preventDefault();
    const outcome = addByCode(query);
    setAnnouncement(outcome.message);
    setQuery('');
  }

  /** One tap: the only unit at once, otherwise the choice of the unit. */
  function tap(product: ProductDto) {
    const options = sellingOptionsOf(product);
    if (options.length === 1) add(product, options[0]!);
    else setChoosing(product);
  }
  function adjust(key: string, delta: number) {
    setCart((current) =>
      current.flatMap((line) => {
        if (lineKey(line) !== key) return [line];
        const value = parseQuantity(line.quantityText);
        const next = (Number.isFinite(value) ? value : 0) + delta;
        return next <= 0 ? [] : [{ ...line, quantityText: quantityText(next) }];
      }),
    );
  }

  // Payments for the API, or an error message for the seller.
  function payments():
    | { payments: CreateSaleInput['payments']; cashReceived: number | null }
    | string {
    if (totals.total <= 0) return 'Il n’y a rien à payer.';
    if (method === 'split') {
      const rows = split.filter((row) => row.amountText.trim() !== '');
      const parsed = rows.map((row) => ({
        method: row.method,
        amount: parseAmount(row.amountText, currency),
        provider: row.method === 'mobile_money' ? row.provider : null,
        reference: null,
      }));
      if (parsed.some((p) => p.amount === null || p.amount === 0))
        return 'Vérifiez les montants des paiements.';
      if (parsed.some((p) => p.method === 'mobile_money' && !p.provider))
        return 'Choisissez l’opérateur Mobile Money.';
      const sum = parsed.reduce((s, p) => s + (p.amount ?? 0), 0);
      if (sum !== totals.total)
        return `Les paiements font ${money(sum)} au lieu de ${money(totals.total)}.`;
      return {
        payments: parsed.map((p) => ({ ...p, amount: p.amount ?? 0 })),
        cashReceived: null,
      };
    }
    if (method === 'mobile_money' && !provider)
      return 'Choisissez l’opérateur Mobile Money.';
    let cashReceived: number | null = null;
    if (method === 'cash' && cashText.trim() !== '') {
      cashReceived = parseAmount(cashText, currency);
      if (cashReceived === null) return 'Somme reçue illisible.';
      if (cashReceived < totals.total) return 'La somme reçue ne suffit pas.';
    }
    return {
      payments: [
        {
          method,
          amount: totals.total,
          provider: method === 'mobile_money' ? provider : null,
          reference:
            method === 'mobile_money' && reference.trim()
              ? reference.trim()
              : null,
        },
      ],
      cashReceived,
    };
  }

  const usesCredit =
    method === 'credit' ||
    (method === 'split' &&
      split.some((row) => row.method === 'credit' && row.amountText.trim()));
  const cashReceived =
    method === 'cash' ? parseAmount(cashText, currency) : null;
  const change =
    cashReceived !== null && cashReceived >= totals.total
      ? cashReceived - totals.total
      : null;

  function submit() {
    setError(null);
    if (!linesValid) return setError('Vérifiez les quantités du panier.');
    if (agreedInvalid) return setError('Vérifiez les prix changés du panier.');
    if (unpriced)
      return setError(
        `Tapez le prix de « ${lineLabel(unpriced.line, unpriced.product)} ».`,
      );
    if (discount === null) return setError('Remise illisible.');
    if (refusal) return setError(refusal);
    const paid = payments();
    if (typeof paid === 'string') return setError(paid);
    if (usesCredit && !customerId)
      return setError('Choisissez le client qui paiera plus tard.');
    startTransition(async () => {
      const failure = await onRecord({
        customer: customers.find((c) => c.id === customerId) ?? null,
        lines: lines.map((priced, index) => ({
          ...priced,
          lineTotal: totals.lines[index]?.lineTotal ?? 0,
          listTotal: totals.lines[index]?.listTotal ?? 0,
        })),
        totals,
        payments: paid.payments,
        cashReceived: paid.cashReceived,
      });
      if (failure) {
        setError(failure);
        return;
      }
      // Ready for the next customer.
      setCart([]);
      setDiscountText('');
      setCashText('');
      setReference('');
      setCustomerId('');
      setMethod('cash');
      setStep('cart');
    });
  }

  function createCustomer() {
    if (!newCustomer) return;
    startTransition(async () => {
      const result = await onCreateCustomer(newCustomer);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setCustomers((current) => [...current, result.customer]);
      setCustomerId(result.customer.id);
      setNewCustomer(null);
      setError(null);
    });
  }

  /** Empties the cart, after a confirmation: a full cart is work. */
  async function clearCart() {
    const ok = await confirm({
      title: 'Vider le panier ?',
      message: 'Tous les articles et la remise seront retirés.',
      confirmLabel: 'Vider le panier',
    });
    if (!ok) return;
    setCart([]);
    setDiscountText('');
    setCashText('');
    setError(null);
    setAnnouncement('Panier vidé.');
    // Back to the products: nothing is left to pay.
    if (step === 'pay') goTo('cart');
  }

  const cartPanel = (
    <section
      aria-labelledby={`${ids}-cart`}
      className="flex flex-col gap-4 overflow-hidden rounded-3xl bg-surface p-4 shadow-sm"
    >
      {/* Same plain header as the products and the payment. */}
      <div className={SECTION_HEAD}>
        <h2
          id={`${ids}-cart`}
          // In the sheet of a trade, the title of the page keeps the focus.
          ref={trade ? undefined : cartTitleRef}
          tabIndex={-1}
          className="flex items-center gap-3 text-xl font-bold focus:outline-none"
        >
          <span className={HEAD_BADGE}>
            <ShoppingCart aria-hidden className="size-6" />
          </span>
          Panier
        </h2>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={() => void clearCart()}
            className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl border-2 border-danger-strong/40 bg-surface px-3 text-base font-bold text-danger-ink hover:bg-danger-soft"
          >
            <Trash2 aria-hidden className="size-5" />
            Vider le panier
          </button>
        )}
      </div>
      {cart.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line px-4 py-8 text-center text-ink-muted">
          <ShoppingCart aria-hidden className="size-8" />
          <p>Touchez un {noun} pour l’ajouter.</p>
        </div>
      ) : (
        <ul
          aria-label="Articles du panier"
          className="flex flex-col divide-y divide-line"
        >
          {lines.map((priced, index) => {
            const { product, option, quantity, line } = priced;
            const key = lineKey(line);
            const inputId = `${ids}-qty-${key}`;
            const invalid = quantityError(option, quantity);
            const unitName = optionName(product, option);
            const computed = totals.lines[index];
            const negotiated =
              computed !== undefined &&
              priced.agreedTotal !== null &&
              computed.lineTotal !== computed.listTotal;
            // The stock warning goes under the first line of the product.
            const firstOfProduct =
              lines.findIndex((l) => l.product.id === product.id) === index;
            const shortage = shortages.find((s) => s.product.id === product.id);
            return (
              <li key={key} className="flex flex-col gap-2 py-3 first:pt-0">
                <div className="flex items-start justify-between gap-2">
                  <label htmlFor={inputId} className="font-semibold">
                    {lineLabel(line, product)}
                    {option.key !== 'stock' && (
                      <span className="block font-normal text-ink-muted">
                        en {unitName}
                      </span>
                    )}
                  </label>
                  <span className="text-right font-bold tabular-nums">
                    {negotiated && (
                      <s className="block font-normal text-ink-muted">
                        {money(computed.listTotal)}
                      </s>
                    )}
                    {money(computed?.lineTotal ?? 0)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjust(key, -1)}
                    aria-label={`Un de moins : ${product.name}, ${unitName}`}
                    className="flex size-12 shrink-0 items-center justify-center rounded-xl border-2 border-line-strong"
                  >
                    <Minus aria-hidden className="size-5" />
                  </button>
                  <input
                    id={inputId}
                    inputMode="decimal"
                    value={line.quantityText}
                    onChange={(event) =>
                      updateLine(key, {
                        quantityText: event.currentTarget.value,
                      })
                    }
                    aria-invalid={invalid ? true : undefined}
                    aria-describedby={invalid ? `${inputId}-error` : undefined}
                    className={`${CONTROL.replace('w-full', 'w-16').replace('px-4', 'px-1')} shrink-0 text-center text-lg font-bold`}
                  />
                  <button
                    type="button"
                    onClick={() => adjust(key, 1)}
                    aria-label={`Un de plus : ${product.name}, ${unitName}`}
                    className="flex size-12 shrink-0 items-center justify-center rounded-xl border-2 border-line-strong"
                  >
                    <Plus aria-hidden className="size-5" />
                  </button>
                  <span className="min-w-0 truncate text-sm text-ink-muted">
                    {unitName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAnnouncement(`${product.name} retiré du panier.`);
                      setCart((current) =>
                        current.filter((l) => lineKey(l) !== key),
                      );
                    }}
                    aria-label={`Retirer ${product.name}, ${unitName}`}
                    className="ml-auto flex size-12 items-center justify-center rounded-xl text-danger-ink hover:bg-danger-soft"
                  >
                    <Trash2 aria-hidden className="size-5" />
                  </button>
                </div>
                {invalid && (
                  <p
                    id={`${inputId}-error`}
                    className="font-medium text-danger-ink"
                  >
                    {invalid}
                  </p>
                )}
                {!invalid && product.openPrice && (
                  <div className="flex flex-col gap-1">
                    {priced.agreedTotal === null && (
                      <p className="font-medium text-danger-ink">
                        Prix à taper.
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setTyping({
                          kind: 'price',
                          key,
                          product,
                          initial: line.agreedText,
                        })
                      }
                      className="inline-flex min-h-12 items-center gap-2 self-start font-semibold text-brand-ink underline-offset-4 hover:underline"
                    >
                      <Tag aria-hidden className="size-5" />
                      {priced.agreedTotal === null
                        ? `Taper le prix : ${lineLabel(line, product)}`
                        : `Changer le prix : ${lineLabel(line, product)}`}
                    </button>
                  </div>
                )}
                {!invalid && !product.openPrice && (
                  <PriceEditor
                    priced={priced}
                    listTotal={computed?.listTotal ?? 0}
                    money={money}
                    onAgree={(agreedText) => updateLine(key, { agreedText })}
                    onAmount={(next, amount) =>
                      updateLine(key, {
                        quantityText: quantityText(next),
                        agreedText: String(amount),
                      })
                    }
                  />
                )}
                {firstOfProduct && shortage && (
                  <StockWarning
                    product={product}
                    wanted={shortage.wanted}
                    rights={stockRights}
                    onCorrect={(counted, reason) =>
                      onCorrectStock(product, counted, reason)
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {cart.length > 0 && (
        <>
          <details className="rounded-xl open:bg-surface-muted open:p-3">
            <summary className="inline-flex min-h-12 cursor-pointer list-none items-center gap-2 font-semibold text-brand-ink underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
              <Percent aria-hidden className="size-5" />
              Faire une remise
            </summary>
            <label
              htmlFor={`${ids}-discount`}
              className="mt-2 block font-semibold"
            >
              Remise sur la vente
            </label>
            <input
              id={`${ids}-discount`}
              inputMode="decimal"
              value={discountText}
              onChange={(event) => setDiscountText(event.currentTarget.value)}
              aria-invalid={discount === null || undefined}
              aria-describedby={
                discount === null ? `${ids}-discount-error` : undefined
              }
              className={`${CONTROL} mt-1`}
            />
            {discount === null && (
              <p
                id={`${ids}-discount-error`}
                className="mt-1 font-medium text-danger-ink"
              >
                Tapez un montant en chiffres, par exemple 500.
              </p>
            )}
          </details>
          {/* Money in green, on its light shade: the large figure
              stands out, and solid green stays for « Valider la vente ». */}
          <div className="flex items-end justify-between gap-2 rounded-xl border-2 border-sales/40 bg-sales-soft px-4 py-3 text-sales-ink">
            <span className="text-lg font-semibold">À payer</span>
            <span className="text-3xl font-extrabold tabular-nums">
              {money(totals.total)}
            </span>
          </div>
          {totals.discount > 0 && (
            <p className="text-ink-muted">
              Dont remise de {money(totals.discount)} sur{' '}
              {money(totals.subtotal)}.
            </p>
          )}
          {totals.listSubtotal > totals.total && (
            <p className="text-ink-muted">
              Prix affichés : {money(totals.listSubtotal)}, soit{' '}
              {money(totals.listSubtotal - totals.total)} de réduction.
            </p>
          )}
          {refusal && <Alert tone="error">{refusal}</Alert>}
        </>
      )}
    </section>
  );

  // Shared by the common checkout and the one of a trade (ADR-085).
  const operatorFields = method === 'mobile_money' && (
    <>
      <ProviderPicker
        value={provider}
        onChange={setProvider}
        label="Opérateur"
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-ref`} className="font-semibold">
          Numéro de transaction (facultatif)
        </label>
        <input
          id={`${ids}-ref`}
          value={reference}
          maxLength={60}
          onChange={(event) => setReference(event.currentTarget.value)}
          className={CONTROL}
        />
      </div>
    </>
  );
  const splitFields = method === 'split' && (
    <ul aria-label="Paiements" className="flex flex-col gap-3">
      {split.map((row, index) => (
        <li
          key={index}
          className="flex flex-col gap-2 rounded-xl bg-surface-muted p-3"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${ids}-split-${index}-method`}
                className="font-semibold"
              >
                Moyen du paiement {index + 1}
              </label>
              <select
                id={`${ids}-split-${index}-method`}
                value={row.method}
                onChange={(event) => {
                  const value = event.currentTarget.value as PaymentMethod;
                  setSplit((rows) =>
                    rows.map((r, i) =>
                      i === index ? { ...r, method: value } : r,
                    ),
                  );
                }}
                className={CONTROL}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label
                htmlFor={`${ids}-split-${index}-amount`}
                className="font-semibold"
              >
                Montant du paiement {index + 1}
              </label>
              <input
                id={`${ids}-split-${index}-amount`}
                inputMode="decimal"
                value={row.amountText}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setSplit((rows) =>
                    rows.map((r, i) =>
                      i === index ? { ...r, amountText: value } : r,
                    ),
                  );
                }}
                className={CONTROL}
              />
            </div>
          </div>
          {row.method === 'mobile_money' && (
            <ProviderPicker
              value={row.provider}
              label={`Opérateur du paiement ${index + 1}`}
              onChange={(value) =>
                setSplit((rows) =>
                  rows.map((r, i) =>
                    i === index ? { ...r, provider: value } : r,
                  ),
                )
              }
            />
          )}
        </li>
      ))}
      {split.length < 5 && (
        <li>
          <button
            type="button"
            onClick={() =>
              setSplit((rows) => [
                ...rows,
                { method: 'card', amountText: '', provider: null },
              ])
            }
            className={buttonClasses('secondary')}
          >
            <Plus aria-hidden className="size-5" />
            Ajouter un paiement
          </button>
        </li>
      )}
    </ul>
  );
  const customerFields = (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${ids}-customer`} className="font-semibold">
        {usesCredit ? 'Client qui paiera plus tard' : 'Client (facultatif)'}
      </label>
      <select
        id={`${ids}-customer`}
        value={customerId}
        onChange={(event) => setCustomerId(event.currentTarget.value)}
        className={CONTROL}
      >
        <option value="">
          {usesCredit ? 'Choisissez un client' : 'Client de passage'}
        </option>
        {customers.map((customer) => (
          <option key={customer.id} value={customer.id}>
            {customer.name}
            {customer.phone ? ` — ${customer.phone}` : ''}
            {customer.balance > 0 ? ` (doit ${money(customer.balance)})` : ''}
          </option>
        ))}
      </select>
      {newCustomer ? (
        <div className="flex flex-col gap-2 rounded-xl bg-surface-muted p-3">
          <label htmlFor={`${ids}-new-name`} className="font-semibold">
            Nom du nouveau client
          </label>
          <input
            id={`${ids}-new-name`}
            value={newCustomer.name}
            maxLength={120}
            onChange={(event) =>
              setNewCustomer({
                ...newCustomer,
                name: event.currentTarget.value,
              })
            }
            className={CONTROL}
          />
          <label htmlFor={`${ids}-new-phone`} className="font-semibold">
            Téléphone (facultatif)
          </label>
          <input
            id={`${ids}-new-phone`}
            type="tel"
            inputMode="tel"
            value={newCustomer.phone}
            maxLength={30}
            onChange={(event) =>
              setNewCustomer({
                ...newCustomer,
                phone: event.currentTarget.value,
              })
            }
            className={CONTROL}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={createCustomer}
              disabled={pending}
              className={buttonClasses('primary')}
            >
              Ajouter le client
            </button>
            <button
              type="button"
              onClick={() => setNewCustomer(null)}
              className={buttonClasses('secondary')}
            >
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setNewCustomer({ name: '', phone: '' })}
          className="inline-flex min-h-12 items-center gap-2 self-start font-bold text-brand-ink underline underline-offset-4"
        >
          <Plus aria-hidden className="size-5" />
          Nouveau client
        </button>
      )}
    </div>
  );
  const alerts = (
    <>
      {shortages.length > 0 && (
        <Alert tone="warning">
          {shortages.length > 1
            ? `${shortages.length} articles dépassent le stock enregistré.`
            : `« ${shortages[0]!.product.name} » dépasse le stock enregistré.`}{' '}
          {stockRights.canCorrect
            ? 'Corrigez le stock dans le panier si le rayon en a plus ; sinon la vente sera signalée au gérant.'
            : 'La vente sera signalée au gérant.'}
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
    </>
  );

  const paymentPanel = (
    <section
      aria-labelledby={`${ids}-pay`}
      className="flex flex-col gap-4 overflow-hidden rounded-3xl bg-surface p-4 shadow-sm"
    >
      {/* Under the cart and its total, read first (owner, 2026-11-22): the
          cart, then how the customer pays, then « Valider la vente ». */}
      <div className={SECTION_HEAD}>
        <h2
          id={`${ids}-pay`}
          className="flex items-center gap-3 text-xl font-bold"
        >
          <span className={HEAD_BADGE}>
            <Wallet aria-hidden className="size-6" />
          </span>
          Paiement
        </h2>
      </div>
      <p id={`${ids}-how`} className="-mt-2 font-bold text-ink-muted">
        Comment le client paie ?
      </p>
      {/* Four round choices in a row, as in mobile money apps. */}
      <div
        role="group"
        aria-labelledby={`${ids}-how`}
        className="grid grid-cols-4 gap-2"
      >
        {PAYMENT_METHODS.map((m) => (
          <MethodButton
            key={m}
            method={m}
            selected={method === m}
            onSelect={() => setMethod(m)}
          />
        ))}
      </div>
      <button
        type="button"
        aria-pressed={method === 'split'}
        onClick={() => setMethod('split')}
        // A rarer choice: a link under the four usual ones.
        className={`inline-flex min-h-12 items-center gap-2 self-start text-base font-bold underline underline-offset-4 ${
          method === 'split' ? 'text-brand-ink decoration-2' : 'text-brand-ink'
        }`}
      >
        <Split aria-hidden className="size-5" />
        Payer avec plusieurs moyens
      </button>

      {method === 'cash' && (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${ids}-cash`} className="font-semibold">
            Le client vous donne (facultatif)
          </label>
          <input
            id={`${ids}-cash`}
            inputMode="decimal"
            value={cashText}
            onChange={(event) => setCashText(event.currentTarget.value)}
            className={CONTROL}
          />
          {/* What customers usually hand over: one tap, the change shows. */}
          <div
            role="group"
            aria-label="Somme reçue en un toucher"
            className="flex flex-wrap gap-2"
          >
            {cashSuggestions(totals.total, currency).map((amount, index) => (
              <button
                key={amount}
                type="button"
                aria-pressed={cashReceived === amount}
                onClick={() => setCashText(String(amount))}
                className={`min-h-12 rounded-full border-2 px-4 text-base font-bold tabular-nums ${
                  cashReceived === amount ? CHOSEN : NOT_CHOSEN
                }`}
              >
                {index === 0 ? 'Le compte' : money(amount)}
              </button>
            ))}
          </div>
          {/* Present before it fills, so that screen readers speak it. */}
          <div aria-live="polite">
            {change !== null && (
              <p className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-sales-soft px-4 py-3 text-sales-ink">
                <span className="font-bold">Monnaie à rendre : </span>
                <span className="text-2xl font-extrabold tabular-nums">
                  {money(change)}
                </span>
              </p>
            )}
          </div>
        </div>
      )}
      {operatorFields}
      {splitFields}

      {customerFields}
      {alerts}
      {/* On a phone the button stays at the bottom of the screen, under
          the thumb, whether the cart or the payment is in view. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-canvas px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:static lg:border-0 lg:bg-transparent lg:p-0">
        <button
          type="button"
          onClick={submit}
          disabled={pending || cart.length === 0 || refusal !== null}
          className={buttonClasses('sell', 'min-h-16 w-full text-xl')}
        >
          {pending
            ? 'Enregistrement…'
            : shortages.length > 0
              ? `Vendre quand même — ${money(totals.total)}`
              : `Valider la vente — ${money(totals.total)}`}
        </button>
      </div>
    </section>
  );

  const dialogs = (
    <>
      {' '}
      {choosing && (
        <UnitPicker
          product={choosing}
          money={money}
          onPick={(option) => add(choosing, option)}
          onClose={() => setChoosing(null)}
        />
      )}
      {typing?.kind === 'amount' && amountProduct && (
        <AmountSheet
          title="Taper un montant"
          amountLabel="Montant que le client paie"
          askWhat
          onDone={(amount, what) => {
            const option = sellingOptionsOf(amountProduct)[0]!;
            addTyped(amountProduct, option, String(amount), what || undefined);
            setAnnouncement(
              `${what || amountProduct.name} : ${money(amount)} ajouté au panier.`,
            );
          }}
          onClose={() => setTyping(null)}
        />
      )}
      {typing?.kind === 'price' && (
        <AmountSheet
          key={typing.key}
          title={`Prix de « ${typing.product.name} »`}
          amountLabel="Prix que le client paie pour cette ligne"
          initialAmount={typing.initial}
          onDone={(amount) => {
            updateLine(typing.key, { agreedText: String(amount) });
            setAnnouncement(`${typing.product.name} : ${money(amount)}.`);
          }}
          onClose={() => setTyping(null)}
        />
      )}
      {canAdd && newCode !== null && (
        <NewProductSheet
          code={newCode}
          currency={currency}
          onClose={() => setNewCode(null)}
          onCreate={async (values) => {
            const result = await onCreateProduct!(values);
            if (result.ok) {
              setNewCode(null);
              add(result.product, sellingOptionsOf(result.product)[0]!);
              setAnnouncement(`${result.product.name} ajouté au panier.`);
            }
            return result;
          }}
        />
      )}
      <BarcodeScanner
        open={scanning}
        onClose={() => setScanning(false)}
        onCode={addByCode}
      />
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {confirmDialog}
    </>
  );

  if (trade) {
    // Pieces are counted one by one; what is weighed or measured counts
    // for one article.
    const articles = lines.reduce(
      (count, { option, quantity }) =>
        count +
        (option.allowsDecimals || !(quantity > 0) ? 1 : Math.round(quantity)),
      0,
    );
    const lowAfter = [...wanted].flatMap(([productId, quantity]) => {
      const product = byId.get(productId);
      if (!product?.trackStock || product.lowStockThreshold === null) return [];
      const left = product.stockQuantity - quantity;
      return left >= 0 && left <= product.lowStockThreshold
        ? [{ product, left: Math.round(left * 1000) / 1000 }]
        : [];
    });
    return (
      <TradeCheckout
        noun={noun}
        ids={ids}
        money={(value) => tradeMoney(value, currency)}
        bars={trade}
        step={step}
        goTo={goTo}
        leave={(href) => trade.onLeave(href, cart.length > 0)}
        search={{
          query,
          setQuery,
          onKeyDown: searchKey,
          inputRef: searchRef,
        }}
        onScan={() => setScanning(true)}
        onAmount={
          amountProduct
            ? () => {
                setError(null);
                setTyping({ kind: 'amount' });
              }
            : undefined
        }
        filters={{
          kinds: bothKinds,
          kind,
          category,
          categories: showCategories ? categories : [],
          choose: (nextKind, nextCategory) => {
            setKind(nextKind);
            setCategory(nextCategory);
          },
        }}
        products={visible}
        cart={cart}
        onTap={tap}
        lines={lines.map((priced, index) => ({
          key: lineKey(priced.line),
          title: `${priced.line.quantityText} × ${lineLabel(priced.line, priced.product)}`,
          detail:
            priced.agreedTotal !== null
              ? 'Prix convenu'
              : priced.quantity === 1 && priced.option.key === 'stock'
                ? null
                : priced.option.key === 'stock'
                  ? `${tradeMoney(priced.product.salePrice, currency)} ${perUnit(priced.product.unit)}`
                  : `En ${optionName(priced.product, priced.option)}`,
          total: totals.lines[index]?.lineTotal ?? 0,
          productId: priced.product.id,
        }))}
        picks={picksOf(
          trade.lots ?? [],
          [...wanted].flatMap(([id, quantity]) => {
            const product = byId.get(id);
            return product ? [{ product, quantity }] : [];
          }),
          trade.today ?? '',
        )}
        articles={articles}
        total={totals.total}
        cartPanel={cartPanel}
        cartRef={cartTitleRef}
        method={method}
        setMethod={setMethod}
        cash={{
          suggestions: cashSuggestions(totals.total, currency),
          received: cashReceived,
          text: cashText,
          setText: setCashText,
          change,
        }}
        methodFields={
          <>
            {operatorFields}
            {splitFields}
          </>
        }
        customer={{
          name: customers.find((c) => c.id === customerId)?.name ?? null,
          required: usesCredit,
          fields: (
            <>
              {customerFields}
              {error && <Alert tone="error">{error}</Alert>}
            </>
          ),
        }}
        alerts={alerts}
        refusal={refusal}
        lowAfter={lowAfter}
        short={shortages.length > 0}
        pending={pending}
        onSubmit={submit}
        dialogs={dialogs}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_24rem]">
      <div
        className={`flex flex-col gap-4 ${step === 'pay' ? 'hidden lg:flex' : ''}`}
      >
        <SaleSteps step={1} label="Touchez ce que vous vendez" />
        {/* Header of the products, as the cart's: title, then search. */}
        <div className="flex flex-wrap items-center gap-3 rounded-3xl bg-surface p-3 shadow-sm">
          <h2 className="flex items-center gap-3 text-xl font-bold">
            <span className={HEAD_BADGE}>
              <Package aria-hidden className="size-6" />
            </span>
            {bothKinds
              ? 'Produits et services'
              : noun === 'service'
                ? 'Services'
                : 'Produits'}
          </h2>
          <div className="relative min-w-0 flex-1 basis-56 sm:ml-auto sm:max-w-sm">
            <label htmlFor={`${ids}-search`} className="sr-only">
              Chercher un {noun} à vendre
            </label>
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-muted"
            />
            <input
              id={`${ids}-search`}
              data-checkout-search
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              // A reader types the code then « Entrée »: an exact code adds
              // its product at once, like the camera (ADR-068).
              onKeyDown={searchKey}
              placeholder={`Chercher un ${noun}`}
              className={`${CONTROL} pl-12`}
            />
          </div>
        </div>
        {bothKinds && (
          <div
            role="group"
            aria-label="Produits ou services"
            className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-muted p-1"
          >
            {(
              [
                { key: null, label: 'Tout', icon: LayoutGrid },
                { key: 'product', label: 'Produits', icon: Package },
                { key: 'service', label: 'Services', icon: Wrench },
              ] as const
            ).map((option) => (
              <button
                key={option.key ?? 'all'}
                type="button"
                aria-pressed={kind === option.key}
                onClick={() => {
                  setKind(option.key);
                  // A category of the other kind would show nothing.
                  setCategory(null);
                }}
                className={`flex min-h-12 items-center justify-center gap-2 rounded-xl text-sm font-bold ${
                  kind === option.key
                    ? 'bg-surface text-brand-ink shadow-sm'
                    : 'text-ink-muted'
                }`}
              >
                <option.icon aria-hidden className="size-5 shrink-0" />
                {option.label}
              </button>
            ))}
          </div>
        )}
        {showCategories && (
          <div
            role="group"
            aria-label="Catégories"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0"
          >
            {[{ id: null, name: 'Tout' }, ...categories].map((c) => (
              <button
                key={c.id ?? 'all'}
                type="button"
                aria-pressed={category === c.id}
                onClick={() => setCategory(c.id)}
                className={`min-h-12 shrink-0 rounded-full border-2 px-4 text-base font-bold ${
                  category === c.id ? CHOSEN : NOT_CHOSEN
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}
        {amountProduct && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setTyping({ kind: 'amount' });
            }}
            className="flex min-h-14 w-full items-center gap-3 rounded-3xl border-2 border-dashed border-line-strong bg-surface px-4 text-left text-lg font-bold hover:border-sales"
          >
            <Calculator
              aria-hidden
              className="size-6 shrink-0 text-sales-ink"
            />
            <span className="flex flex-col">
              Taper un montant
              <span className="text-sm font-normal text-ink-muted">
                Pour ce qui n’est pas dans vos {noun}s
              </span>
            </span>
          </button>
        )}
        {visible.length === 0 ? (
          <p className="text-ink-muted">Aucun {noun} ne correspond.</p>
        ) : (
          <ul
            aria-label="Produits à vendre"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
          >
            {visible.map((product) => {
              const inCart = cart.filter(
                (line) => line.productId === product.id,
              );
              return (
                <li key={product.id}>
                  <button
                    type="button"
                    onClick={() => tap(product)}
                    className={`relative flex h-full min-h-36 w-full flex-col items-start gap-3 rounded-3xl bg-surface p-3.5 text-left transition-transform active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 ${
                      inCart.length > 0
                        ? 'ring-[2.5px] ring-sales-strong ring-inset'
                        : 'hover:ring-2 hover:ring-line hover:ring-inset'
                    }`}
                  >
                    {/* No aria-label: the stock and the cart are read too. */}
                    <span className="sr-only">Ajouter </span>
                    <ProductTile product={product} size="sm" />
                    <span className="flex flex-col gap-0.5">
                      <span className="line-clamp-2 font-bold">
                        {product.name}
                      </span>
                      <span className="font-extrabold tabular-nums text-sales-ink">
                        {product.openPrice
                          ? 'Prix à taper'
                          : money(product.salePrice)}
                      </span>
                    </span>
                    {product.stockLevel === 'out' && (
                      <span className="text-base text-danger-ink">
                        {STOCK_LEVEL_LABELS.out}
                      </span>
                    )}
                    {product.stockLevel === 'low' && (
                      <span className="text-base text-warning-ink">
                        Reste{' '}
                        {formatQuantity(product.stockQuantity, product.unit)}
                      </span>
                    )}
                    {inCart.length === 0 && (
                      <span
                        aria-hidden
                        className="absolute top-2.5 right-2.5 flex size-7.5 items-center justify-center rounded-full bg-canvas"
                      >
                        <Plus className="size-4.5" strokeWidth={2.4} />
                      </span>
                    )}
                    {inCart.length > 0 && (
                      <span className="absolute top-2.5 right-2.5 flex h-7.5 min-w-7.5 items-center justify-center rounded-full bg-ink px-2 text-base font-extrabold text-canvas">
                        <span className="sr-only">, </span>
                        {inCart.length === 1
                          ? inCart[0]!.quantityText
                          : `${inCart.length} lignes`}
                        <span className="sr-only"> dans le panier</span>
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div
        // Room under the payment for the button fixed at the bottom.
        className={`flex flex-col gap-4 ${step === 'cart' ? 'hidden lg:flex' : 'pb-28 lg:pb-0'}`}
      >
        {step === 'pay' && (
          <SaleSteps step={2} label="Comment le client paie ?" />
        )}
        {step === 'pay' && (
          <button
            type="button"
            onClick={() => goTo('cart')}
            className={`${buttonClasses('secondary')} lg:hidden`}
          >
            <ArrowLeft aria-hidden className="size-5" />
            Ajouter d’autres {noun}s
          </button>
        )}
        {/* The same order everywhere: the cart and what is to be paid,
            then how it is paid, then the button that validates. */}
        {cartPanel}
        {cart.length > 0 && paymentPanel}
      </div>

      {step === 'cart' && cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-20 px-4 lg:hidden">
          <button
            type="button"
            onClick={() => goTo('pay')}
            aria-label={`Encaisser — ${money(totals.total)}, ${cart.length} article${cart.length > 1 ? 's' : ''}`}
            className="flex min-h-16 w-full items-center gap-3 rounded-full bg-ink py-2 pr-2.5 pl-6 text-left text-canvas"
          >
            <span className="flex flex-1 flex-col">
              <span className="font-bold">
                {cart.length} article{cart.length > 1 ? 's' : ''}
              </span>
              <span className="text-xl font-extrabold tabular-nums">
                {money(totals.total)}
              </span>
            </span>
            <span className="flex min-h-12 items-center gap-1.5 rounded-full bg-surface px-5 text-lg font-extrabold text-sales-ink">
              Encaisser
              <ChevronRight aria-hidden className="size-5" />
            </span>
          </button>
        </div>
      )}
      {dialogs}
    </div>
  );
}
