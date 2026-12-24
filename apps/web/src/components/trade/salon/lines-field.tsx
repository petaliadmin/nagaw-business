'use client';

import {
  DEFAULT_DURATION,
  durationText,
  parseAmount,
  type OrderDto,
  type ProductDto,
  type Shade,
} from '@nagaw/shared';
import { useState } from 'react';
import { CONTROL } from '@/components/form-field';
import { tradeMoney } from '../money';
import { Chip } from '../parts';
import { TradeIcon } from '../trade-icon';
import { ShadePicker } from './shades';

export type SalonOffer = Pick<
  ProductDto,
  'id' | 'kind' | 'name' | 'salePrice' | 'openPrice' | 'durationMinutes'
>;

export interface SalonLine {
  key: string;
  productId: string | null;
  label: string;
  service: boolean;
  quantity: number;
  /** As typed, for the whole line. */
  price: string;
  minutes: number;
  shade: Shade | null;
  note: string;
}

export const lineOf = (offer: SalonOffer): SalonLine => ({
  key: offer.id,
  productId: offer.id,
  label: offer.name,
  service: offer.kind === 'service',
  quantity: 1,
  price:
    offer.openPrice || offer.salePrice === 0 ? '' : String(offer.salePrice),
  minutes: offer.durationMinutes ?? DEFAULT_DURATION,
  shade: null,
  note: '',
});

export const linesOfOrder = (order: OrderDto): SalonLine[] =>
  order.lines.map((line, index) => ({
    key: `${line.productId ?? 'libre'}-${index}`,
    productId: line.productId,
    label: line.label,
    service: line.service ?? line.productId === null,
    quantity: line.quantity,
    price: String(line.lineTotal),
    minutes: 0,
    shade: line.shade ?? null,
    note: line.note,
  }));

const amountOf = (line: SalonLine, currency: string) =>
  line.price.trim() === '' ? null : parseAmount(line.price, currency);

export const linesTotal = (lines: SalonLine[], currency: string) =>
  lines.reduce((sum, line) => sum + (amountOf(line, currency) ?? 0), 0);

/** What is missing before saving; '' when all is said. */
export function linesProblem(lines: SalonLine[], currency: string): string {
  if (lines.length === 0) return 'Choisissez une prestation.';
  const unpriced = lines.find((line) => amountOf(line, currency) === null);
  return unpriced ? `Tapez le prix de « ${unpriced.label} ».` : '';
}

/** The lines as the API reads them, in one hidden field. */
export function LinesInput({
  lines,
  currency,
}: {
  lines: SalonLine[];
  currency: string;
}) {
  return (
    <input
      type="hidden"
      name="lines"
      value={JSON.stringify(
        lines.map((line) => ({
          productId: line.productId,
          label: line.productId ? '' : line.label,
          quantity: line.quantity,
          // Never null: it would silently mean « the price of the catalogue ».
          agreedTotal: amountOf(line, currency) ?? -1,
          note: line.note,
          shade: line.shade,
        })),
      )}
    />
  );
}

/** What is done and sold: a touch adds it, its price can change. */
export function LinesField({
  offers,
  lines,
  currency,
  onChange,
}: {
  offers: SalonOffer[];
  lines: SalonLine[];
  currency: string;
  onChange: (lines: SalonLine[]) => void;
}) {
  const [shading, setShading] = useState('');
  const change = (key: string, part: Partial<SalonLine>) =>
    onChange(
      lines.map((line) => (line.key === key ? { ...line, ...part } : line)),
    );
  const groups = [
    ['Prestations', offers.filter((offer) => offer.kind === 'service')],
    ['Produits vendus', offers.filter((offer) => offer.kind !== 'service')],
  ] as const;
  return (
    <div className="flex flex-col gap-[14px]">
      {groups.map(
        ([title, list]) =>
          list.length > 0 && (
            <div key={title} role="group" aria-label={title}>
              <p className="mb-[4px] font-semibold">{title}</p>
              <div className="-mx-[16px] flex gap-[6px] overflow-x-auto px-[16px] py-[4px] [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
                {list.map((offer) => {
                  const chosen = lines.some(
                    (line) => line.productId === offer.id,
                  );
                  return (
                    <Chip
                      key={offer.id}
                      chosen={chosen}
                      className="px-[12px]"
                      onClick={() =>
                        onChange(
                          chosen
                            ? lines.filter(
                                (line) => line.productId !== offer.id,
                              )
                            : [...lines, lineOf(offer)],
                        )
                      }
                    >
                      {offer.name}
                    </Chip>
                  );
                })}
              </div>
            </div>
          ),
      )}
      {lines.length > 0 && (
        <ul aria-label="Choisies" className="flex flex-col">
          {lines.map((line) => (
            <li
              key={line.key}
              className="flex flex-col gap-[8px] border-b border-line py-[10px]"
            >
              <div className="flex items-center gap-[8px]">
                <span className="min-w-0 flex-1">
                  <b className="block text-[1.0625rem] leading-[1.25] break-words">
                    {line.label}
                    {line.quantity !== 1 &&
                      ` × ${String(line.quantity).replace('.', ',')}`}
                  </b>
                  <span className="text-[0.9375rem] text-ink-muted">
                    {line.service
                      ? line.minutes > 0
                        ? durationText(line.minutes)
                        : 'Prestation'
                      : 'Produit vendu'}
                  </span>
                </span>
                <input
                  aria-label={`Prix de ${line.label}`}
                  inputMode="numeric"
                  autoComplete="off"
                  value={line.price}
                  onChange={(event) =>
                    change(line.key, { price: event.currentTarget.value })
                  }
                  className={`${CONTROL} max-w-[112px] text-right`}
                />
                <button
                  type="button"
                  aria-label={`Retirer ${line.label}`}
                  onClick={() =>
                    onChange(lines.filter((other) => other.key !== line.key))
                  }
                  className="flex size-[44px] shrink-0 items-center justify-center"
                >
                  <TradeIcon name="cross" />
                </button>
              </div>
              {line.service &&
                (shading === line.key || line.shade ? (
                  <ShadePicker
                    name={`teinte-${line.key}`}
                    value={line.shade}
                    onChange={(shade) => {
                      change(line.key, { shade });
                      if (!shade) setShading('');
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setShading(line.key)}
                    className="min-h-[44px] self-start font-bold text-trade-link underline"
                  >
                    Choisir une teinte
                    <span className="sr-only"> pour {line.label}</span>
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
      <p
        aria-live="polite"
        className="flex justify-between border-t-2 border-ink pt-[4px] text-[1.3125rem] leading-[34px] font-bold"
      >
        <span>Total</span>
        <span className="tabular-nums">
          {tradeMoney(linesTotal(lines, currency), currency)}
        </span>
      </p>
    </div>
  );
}
