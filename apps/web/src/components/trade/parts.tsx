import type { ButtonHTMLAttributes, ReactNode } from 'react';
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

/** A line of a list: a name, a detail, and an amount or a state. */
export function TradeRow({
  title,
  detail,
  children,
}: {
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <span className="flex min-h-[60px] w-full items-center gap-[12px] border-b border-line py-[7px] text-left">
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

/** « Racheter », « Rappeler »: what to do about a line. */
export function TradeTag({
  tone,
  children,
}: {
  tone: 'warning' | 'danger' | 'neutral';
  children: ReactNode;
}) {
  const tones = {
    warning: 'bg-warning-soft text-warning-ink',
    danger: 'bg-danger-soft text-danger-ink',
    neutral: 'bg-surface text-ink',
  };
  return (
    <span
      className={`inline-block rounded-[12px] px-[8px] py-[3px] text-[0.875rem] font-bold whitespace-nowrap ${tones[tone]}`}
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
  tone: 'success' | 'warning';
  icon: TradeIconName;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex shrink-0 items-center gap-[11px] rounded-[18px] px-[14px] py-[12px] text-[1rem] leading-[1.3] font-semibold ${
        tone === 'success'
          ? 'bg-sales-soft text-sales-ink'
          : 'bg-warning-soft text-warning-ink'
      }`}
    >
      <TradeIcon name={icon} size={24} stroke={2.8} />
      <span>{children}</span>
    </div>
  );
}
