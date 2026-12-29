'use client';

import {
  LABOUR_LINE,
  parseAmount,
  REPAIR_FAULT_KEYS,
  REPAIR_FAULTS,
  type RepairFault,
  type TelephonySettingsDto,
} from '@nagaw/shared';
import { CONTROL } from '@/components/form-field';
import {
  repairLinesToSend,
  toggleFault,
  type RepairLine,
} from '@/lib/telephony';
import { tradeMoney } from '../money';
import { TradeIcon } from '../trade-icon';

// Where each part is on the drawing, 216 × 356.
const PLACES: Record<RepairFault, string> = {
  camera: 'top-[14px] left-[28px] h-[48px] w-[92px]',
  screen: 'top-[70px] left-[28px] h-[130px] w-[160px]',
  battery: 'top-[208px] left-[28px] h-[76px] w-[160px]',
  port: 'top-[292px] left-[58px] h-[48px] w-[100px]',
};

export interface RepairPart {
  id: string;
  name: string;
  salePrice: number;
  /** Null: its stock is not counted. */
  left: number | null;
}

/**
 * « Diagnostic au toucher » (ADR-091): what is broken is touched on the
 * phone, and the price builds up. Nothing touched: it comes later.
 */
export function DiagnosisField({
  lines,
  onChange,
  settings,
  parts,
  currency,
  errors = {},
}: {
  lines: RepairLine[];
  onChange: (lines: RepairLine[]) => void;
  settings: TelephonySettingsDto;
  parts: RepairPart[];
  currency: string;
  errors?: Record<string, string>;
}) {
  const total = lines.reduce(
    (sum, line) => sum + (parseAmount(line.price || '0', currency) ?? 0),
    0,
  );
  const change = (key: string, part: Partial<RepairLine>) =>
    onChange(
      lines.map((line) => (line.key === key ? { ...line, ...part } : line)),
    );
  return (
    <div className="grid grid-cols-1 gap-[18px] md:grid-cols-[216px_1fr]">
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(repairLinesToSend(lines))}
      />
      <div
        role="group"
        aria-label="Ce qui est cassé"
        className="relative h-[356px] w-[216px] justify-self-center"
      >
        <svg
          aria-hidden
          width="216"
          height="356"
          viewBox="0 0 216 356"
          className="absolute inset-0"
        >
          <rect x="14" width="188" height="356" rx="32" fill="#121212" />
        </svg>
        {REPAIR_FAULT_KEYS.map((fault) => {
          const broken = lines.some((line) => line.fault === fault);
          return (
            <button
              key={fault}
              type="button"
              aria-pressed={broken}
              onClick={() => onChange(toggleFault(lines, fault, settings))}
              className={`absolute flex items-center justify-center gap-[6px] rounded-[14px] text-[1rem] font-bold focus-visible:outline-gold ${PLACES[fault]} ${
                broken ? 'bg-[#d8261c] text-white' : 'bg-[#98cbe7] text-night'
              }`}
            >
              {broken && <TradeIcon name="cross" size={18} stroke={3} />}
              {REPAIR_FAULTS[fault]}
            </button>
          );
        })}
      </div>
      <div className="flex min-w-0 flex-col gap-[14px]">
        <p>
          <span className="block font-semibold">Réparation</span>
          <b className="metier-title block text-[2.625rem]" aria-live="polite">
            {tradeMoney(total, currency)}
          </b>
        </p>
        {lines.length === 0 && (
          <p className="rounded-[18px] bg-surface px-[14px] py-[12px] font-semibold">
            Touchez ce qui est cassé. Vous ne savez pas encore ? Laissez vide,
            et donnez le prix après le diagnostic.
          </p>
        )}
        <ul aria-label="Pièces et travail" className="flex flex-col">
          {lines.map((line, index) => {
            const error = Object.entries(errors).find(([field]) =>
              field.startsWith(`lines.${index}.`),
            )?.[1];
            const named = line.label || `ligne ${index + 1}`;
            return (
              <li
                key={line.key}
                className="flex flex-col gap-[8px] border-b border-line py-[10px]"
              >
                <div className="flex items-center gap-[8px]">
                  {line.fault || line.label === LABOUR_LINE ? (
                    <b className="min-w-0 flex-1 text-[1.0625rem]">
                      {line.label}
                    </b>
                  ) : (
                    <input
                      aria-label={`Travail ${index + 1}`}
                      placeholder="Nettoyage, logiciel…"
                      maxLength={120}
                      autoComplete="off"
                      value={line.label}
                      onChange={(event) =>
                        change(line.key, { label: event.currentTarget.value })
                      }
                      className={`${CONTROL} min-w-0 flex-1`}
                    />
                  )}
                  <input
                    aria-label={`Prix, ${named}`}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="Prix"
                    value={line.price}
                    onChange={(event) =>
                      change(line.key, { price: event.currentTarget.value })
                    }
                    aria-invalid={error ? true : undefined}
                    className={`${CONTROL} !w-[116px] shrink-0 text-right tabular-nums`}
                  />
                  <button
                    type="button"
                    aria-label={`Retirer ${named}`}
                    onClick={() =>
                      onChange(
                        line.fault
                          ? toggleFault(lines, line.fault, settings)
                          : lines.filter((other) => other.key !== line.key),
                      )
                    }
                    className="flex size-[44px] shrink-0 items-center justify-center"
                  >
                    <TradeIcon name="cross" />
                  </button>
                </div>
                {line.fault && parts.length > 0 && (
                  <select
                    aria-label={`Pièce du stock, ${named}`}
                    value={line.productId}
                    onChange={(event) => {
                      const part = parts.find(
                        (p) => p.id === event.currentTarget.value,
                      );
                      change(line.key, {
                        productId: part?.id ?? '',
                        ...(part &&
                          !line.price && { price: String(part.salePrice) }),
                      });
                    }}
                    className={CONTROL}
                  >
                    <option value="">Pièce hors du stock</option>
                    {parts.map((part) => (
                      <option key={part.id} value={part.id}>
                        {part.name}
                        {part.left === null
                          ? ''
                          : part.left > 0
                            ? `, reste ${part.left}`
                            : ', à commander'}
                      </option>
                    ))}
                  </select>
                )}
                {error && (
                  <p className="font-medium text-danger-ink">{error}</p>
                )}
              </li>
            );
          })}
        </ul>
        {lines.length < 12 && (
          <button
            type="button"
            onClick={() =>
              onChange([
                ...lines,
                {
                  key: crypto.randomUUID(),
                  fault: null,
                  label: '',
                  productId: '',
                  price: '',
                },
              ])
            }
            className="min-h-[44px] self-start font-bold underline"
          >
            Ajouter un autre travail
          </button>
        )}
      </div>
    </div>
  );
}
