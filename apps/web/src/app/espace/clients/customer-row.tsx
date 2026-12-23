'use client';

import type { CustomerDto } from '@nagaw/shared';
import { EllipsisVertical, MessageCircle } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useId, useState } from 'react';
import {
  ContactAvatar,
  SheetLoading,
} from '@/components/contacts/contact-actions';
import { Badge } from '@/components/ui/badge';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { HexInitials } from '@/components/trade/parts';
import { creditReminderText, whatsappLink } from '@/lib/sales/ticket';

// Loaded when « ⋮ » is touched: the list stays light (performance budget).
const CustomerActions = dynamic(
  () => import('./customer-actions').then((mod) => mod.CustomerActions),
  { ssr: false, loading: SheetLoading },
);

/**
 * One customer of the list: avatar, name and what they owe open the card;
 * « ⋮ » opens the actions on this customer in a sheet. Who owes, and has a
 * number, gets « Relancer » on the card itself (ADR-062).
 */
export function CustomerRow({
  customer,
  organizationId,
  shopName,
  countryCode,
  owed,
  canManage,
  canDocument,
  shownOwed,
}: {
  customer: CustomerDto;
  organizationId: string;
  shopName: string;
  countryCode: string;
  /** What the customer owes, formatted; null when nothing. */
  owed: string | null;
  canManage: boolean;
  canDocument: boolean;
  /** In a trade (ADR-085): the amount as its screens write it. */
  shownOwed?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const sheetId = useId();
  const href = `/espace/clients/${customer.id}`;

  const sheet = (
    <BottomSheet
      id={sheetId}
      open={open}
      title={customer.name}
      onClose={() => setOpen(false)}
    >
      <CustomerActions
        customer={customer}
        organizationId={organizationId}
        shopName={shopName}
        countryCode={countryCode}
        owed={owed}
        canManage={canManage}
        canDocument={canDocument}
      />
    </BottomSheet>
  );

  if (shownOwed !== undefined)
    return (
      <li className="flex min-h-[68px] items-center gap-[4px] border-b border-line">
        <Link
          href={href}
          className="flex min-w-0 flex-1 items-center gap-[12px] py-[7px]"
        >
          <HexInitials name={customer.name} owes={shownOwed !== null} />
          <span className="flex min-w-0 flex-col">
            <span className="text-[1.0625rem] leading-[1.25] font-bold break-words">
              {customer.name}
            </span>
            <span className="text-[0.9375rem] leading-[1.3] text-ink-muted">
              {shownOwed ? (
                <>
                  Doit{' '}
                  <span className="montant-prive font-bold text-warning-ink">
                    {shownOwed}
                  </span>
                </>
              ) : (
                customer.phone || 'Ne doit rien'
              )}
            </span>
          </span>
        </Link>
        {canManage && owed && customer.phone && (
          <a
            href={whatsappLink(
              creditReminderText(customer.name, shopName, owed),
              customer.phone,
              countryCode,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-[44px] shrink-0 items-center rounded-[22px] bg-trade-tile px-[12px] text-[1rem] font-bold text-trade-link"
          >
            Rappeler
            <span className="sr-only"> {customer.name} sur WhatsApp</span>
          </a>
        )}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? sheetId : undefined}
          aria-label={`Plus d’actions pour ${customer.name}`}
          onClick={() => setOpen(true)}
          className="-mr-[10px] flex size-[44px] shrink-0 items-center justify-center rounded-full"
        >
          <EllipsisVertical aria-hidden className="size-5" />
        </button>
        {sheet}
      </li>
    );

  return (
    // One card: the link fills it, « ⋮ » sits discreetly at its end.
    <li className="flex flex-wrap items-center rounded-3xl bg-surface pr-1">
      <Link
        href={href}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-2xl py-3 pl-3 md:pl-4"
      >
        <ContactAvatar person={customer} />
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="flex min-w-0 flex-col">
            <span className="font-bold break-words">{customer.name}</span>
            {customer.phone && (
              <span className="text-ink-muted">{customer.phone}</span>
            )}
          </span>
          {owed ? (
            <Badge tone="warning">Doit {owed}</Badge>
          ) : (
            <Badge tone="success">Ne doit rien</Badge>
          )}
        </span>
      </Link>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? sheetId : undefined}
        aria-label={`Plus d’actions pour ${customer.name}`}
        onClick={() => setOpen(true)}
        // 48 px to touch (DESIGN.md), but no border: the card stays calm.
        className="flex size-12 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink"
      >
        <EllipsisVertical aria-hidden className="size-5" />
      </button>
      {/* One touch to remind who owes: the message is already written. */}
      {canManage && owed && customer.phone && (
        <div className="w-full px-3 pb-3 md:px-4">
          <a
            href={whatsappLink(
              creditReminderText(customer.name, shopName, owed),
              customer.phone,
              countryCode,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-sales-soft px-4 text-base font-bold text-sales-ink hover:bg-surface-muted"
          >
            <MessageCircle aria-hidden className="size-5 shrink-0" />
            Relancer
            <span className="sr-only"> {customer.name} sur WhatsApp</span>
          </a>
        </div>
      )}
      {sheet}
    </li>
  );
}
