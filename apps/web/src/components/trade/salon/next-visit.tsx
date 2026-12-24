'use client';

import { hoursText } from '@nagaw/shared';
import Link from 'next/link';
import { useState } from 'react';
import { longDay } from '@/lib/salon';
import { Chip, PAGE_ACTION, PageAction } from '../parts';
import { TradeIcon } from '../trade-icon';

export interface VisitProposal {
  weeks: number;
  on: string;
  time: string | null;
  /** Null when nobody was chosen: nothing to check. */
  free: boolean | null;
  /** The message, ready to send. */
  whatsapp: string;
  /** The form of an appointment, filled. */
  book: string | null;
}

/** « Prochain passage conseillé »: proposed on WhatsApp, never booked alone. */
export function NextVisit({
  firstName,
  staffName,
  proposals,
}: {
  firstName: string;
  staffName: string | null;
  proposals: VisitProposal[];
}) {
  const [weeks, setWeeks] = useState<number | null>(
    (proposals.find((proposal) => proposal.free !== false) ?? proposals[0])
      ?.weeks ?? null,
  );
  const chosen = proposals.find((proposal) => proposal.weeks === weeks);
  return (
    <section
      aria-labelledby="prochain"
      className="flex shrink-0 flex-col gap-[14px]"
    >
      <h2 id="prochain" className="text-[1.0625rem] font-bold">
        Prochain passage conseillé
      </h2>
      {chosen && (
        <div
          aria-live="polite"
          className="rounded-[18px] bg-trade-tile p-[16px]"
        >
          <p className="font-semibold">
            Dans {chosen.weeks} semaine{chosen.weeks > 1 ? 's' : ''}
          </p>
          <p className="metier-title mt-[2px] text-[2.375rem] max-[359px]:text-[1.875rem]">
            {longDay(chosen.on).split(' ').slice(1).join(' ')}
            {chosen.time && `, ${hoursText(chosen.time)}`}
          </p>
          <p className="mt-[8px] leading-[1.35]">
            {staffName && chosen.free === true && `${staffName} est libre. `}
            {staffName &&
              chosen.free === false &&
              `${staffName} a déjà quelqu’un à cette heure. `}
            {firstName} recevra une proposition sur WhatsApp, à confirmer.
          </p>
          {chosen.book && (
            <Link
              href={chosen.book}
              prefetch={false}
              className="mt-[4px] inline-flex min-h-[44px] items-center font-bold underline"
            >
              Elle est d’accord : noter le rendez-vous
            </Link>
          )}
        </div>
      )}
      <div
        role="group"
        aria-label="Dans combien de temps"
        className="flex flex-wrap gap-[8px]"
      >
        {proposals.map((proposal) => (
          <Chip
            key={proposal.weeks}
            chosen={proposal.weeks === weeks}
            className="px-[14px]"
            onClick={() => setWeeks(proposal.weeks)}
          >
            {proposal.weeks} semaine{proposal.weeks > 1 ? 's' : ''}
          </Chip>
        ))}
        <Chip
          chosen={weeks === null}
          className="px-[14px]"
          onClick={() => setWeeks(null)}
        >
          Aucun
        </Chip>
      </div>
      {chosen && (
        <PageAction room={false}>
          <a
            href={chosen.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className={PAGE_ACTION}
          >
            <TradeIcon name="send" stroke={2.6} />
            Proposer ce créneau
          </a>
        </PageAction>
      )}
    </section>
  );
}
