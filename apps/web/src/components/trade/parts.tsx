import type { ButtonHTMLAttributes, ReactNode } from 'react';
import Link from 'next/link';
import { TradeIcon, type TradeIconName } from './trade-icon';

/** The gold button, one per screen: what the person came to do. */
export const TRADE_ACTION =
  'flex h-[58px] w-full items-center justify-center gap-[10px] rounded-[29px] bg-gold px-4 text-[1.25rem] font-bold text-night hover:bg-gold-strong disabled:cursor-not-allowed disabled:opacity-60';

/** Holds the gold button at the bottom of a phone, under the thumb. */
export function ActionBar({
  children,
  className = 'lg:hidden',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-20 border-t border-line bg-canvas px-[16px] pt-[12px] pb-[calc(16px+env(safe-area-inset-bottom))] print:hidden ${className}`}
    >
      {children}
    </div>
  );
}

/** A filter or an amount among a few: chosen, it turns black. */
export function Chip({
  chosen,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { chosen: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      className={`h-[44px] min-w-[44px] shrink-0 rounded-[22px] border-2 border-ink px-[9px] text-[1rem] font-bold whitespace-nowrap ${
        chosen ? 'bg-ink text-canvas' : 'bg-canvas text-ink'
      } ${className}`}
      {...props}
    />
  );
}

/** The same, for a filter that is an address: the page can be sent. */
export function ChipLink({
  href,
  chosen,
  children,
}: {
  href: string;
  chosen: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      // A row of filters would fetch as many pages ahead (Phase 17).
      prefetch={false}
      aria-current={chosen ? 'true' : undefined}
      className={`flex h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[22px] border-2 border-ink px-[12px] text-[1rem] font-bold whitespace-nowrap ${
        chosen ? 'bg-ink text-canvas' : 'bg-canvas text-ink'
      }`}
    >
      {children}
    </Link>
  );
}

/** Filters on one line, that slides on a phone and wraps on a computer. */
export function ChipRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      className="-mx-[16px] flex shrink-0 gap-[6px] overflow-x-auto px-[16px] py-[4px] [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
    >
      {children}
    </nav>
  );
}

const FLOATING =
  'fixed inset-x-0 bottom-0 z-20 border-t border-line bg-canvas px-[16px] pt-[12px] pb-[calc(16px+env(safe-area-inset-bottom))] md:inset-x-auto md:right-8 md:bottom-8 md:border-0 md:bg-transparent md:p-0 print:hidden';

/** What the gold button covers at the end of a page. */
export function ActionRoom() {
  return (
    <div aria-hidden className="h-[72px] shrink-0 md:h-[48px] print:hidden" />
  );
}

/**
 * The gold button of a page: under the thumb on a phone, in the corner on a
 * computer. It keeps its own room under the last block of the page.
 */
export function PageAction({
  children,
  room = true,
}: {
  children: ReactNode;
  /** False when the button is not the last block: `ActionRoom` closes it. */
  room?: boolean;
}) {
  return (
    <>
      {room && <ActionRoom />}
      <div className={FLOATING}>{children}</div>
    </>
  );
}

/** The gold button of `PageAction`, as wide as its words on a computer. */
export const PAGE_ACTION = `${TRADE_ACTION} md:w-auto md:px-8`;

/** « WhatsApp », « Imprimer »: what to do with a ticket. */
export const TICKET_TILE =
  'flex min-h-[60px] flex-col justify-center rounded-[18px] bg-trade-tile px-[11px] py-[9px] text-left hover:bg-trade-card';

/** A figure and its name, on the colour of the trade: « 6 000 F Espèces ». */
export function TradeStat({
  value,
  label,
  hideable = false,
}: {
  value: string;
  label: string;
  /** Blurred by « Masquer ». */
  hideable?: boolean;
}) {
  return (
    <div className="flex min-h-[60px] min-w-0 flex-col-reverse justify-center rounded-[18px] bg-trade-tile px-[12px] py-[9px]">
      <dt className="text-[0.875rem] font-semibold">{label}</dt>
      <dd
        className={`metier-title text-[1.25rem] break-words ${hideable ? 'montant-prive' : ''}`}
      >
        {value}
      </dd>
    </div>
  );
}

/** The initials of a person in the hexagon of Nagaw, gold when they owe. */
export function HexInitials({ name, owes }: { name: string; owes: boolean }) {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
  return (
    <span
      aria-hidden
      className={`flex h-[52px] w-[46px] shrink-0 items-center justify-center text-[1rem] font-black [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)] ${
        owes ? 'bg-gold text-night' : 'bg-trade-tile text-ink'
      }`}
    >
      {letters}
    </span>
  );
}

/** A line of a list: a name, a detail, and an amount or a state. */
export function TradeRow({
  lead,
  title,
  detail,
  children,
}: {
  /** A picture before the name. */
  lead?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <span className="flex min-h-[60px] w-full items-center gap-[12px] border-b border-line py-[7px] text-left">
      {lead}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[1.0625rem] leading-[1.25] font-bold break-words">
          {title}
        </span>
        {detail && (
          <span className="text-[0.9375rem] leading-[1.3] text-ink-muted">
            {detail}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right text-[1.0625rem] font-bold tabular-nums">
        {children}
      </span>
    </span>
  );
}

const TONES = {
  success: 'bg-sales-soft text-sales-ink',
  warning: 'bg-warning-soft text-warning-ink',
  danger: 'bg-danger-soft text-danger-ink',
  neutral: 'bg-surface text-ink',
};

/** « Racheter », « Rappeler »: what to do about a line. */
export function TradeTag({
  tone,
  children,
}: {
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-block rounded-[12px] px-[8px] py-[3px] text-[0.875rem] font-bold whitespace-nowrap ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

/** A sentence that matters now, on its colour, with its icon. */
export function TradeNote({
  tone,
  icon,
  children,
}: {
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  icon: TradeIconName;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex shrink-0 items-center gap-[11px] rounded-[18px] px-[14px] py-[12px] text-[1rem] leading-[1.3] font-semibold ${TONES[tone]}`}
    >
      <TradeIcon name={icon} size={24} stroke={2.8} />
      <span>{children}</span>
    </div>
  );
}

/** The amount in large, that the seller reads aloud. */
export function BigAmount({ children }: { children: string }) {
  return (
    <p
      className={`metier-title whitespace-nowrap ${
        // From 1 000 000 F, smaller, so that it holds on a small phone.
        children.length > 9 ? 'text-[2.5rem]' : 'text-[3.375rem]'
      }`}
    >
      {children}
    </p>
  );
}
