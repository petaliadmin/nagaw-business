import Form from 'next/form';
import type { ReactNode } from 'react';
import { TradeIcon } from './trade-icon';

/** The search of a page of a trade: its words go in the address. */
export function TradeSearch({
  action,
  label,
  placeholder,
  value,
  hidden = {},
  children,
}: {
  action: string;
  label: string;
  placeholder: string;
  value: string;
  /** Filters kept with the search. */
  hidden?: Record<string, string>;
  /** Beside the field: the camera. */
  children?: ReactNode;
}) {
  return (
    <div className="flex shrink-0 gap-[8px]">
      <Form
        action={action}
        role="search"
        className="flex h-[48px] min-w-0 flex-1 items-center gap-[10px] rounded-[18px] border-2 border-ink px-[14px] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-trade"
      >
        <TradeIcon name="search" size={22} />
        {Object.entries(hidden).map(
          ([name, kept]) =>
            kept && <input key={name} type="hidden" name={name} value={kept} />,
        )}
        <input
          // Another search from elsewhere starts the field again.
          key={value}
          type="search"
          name="q"
          defaultValue={value}
          aria-label={label}
          placeholder={placeholder}
          autoComplete="off"
          enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent px-[2px] text-[1rem] outline-none placeholder:text-ink-muted"
        />
      </Form>
      {children}
    </div>
  );
}
