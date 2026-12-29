'use client';

import {
  dishTimer,
  dishWishes,
  waitText,
  type KitchenTicketDto,
  type TicketLineDto,
} from '@nagaw/shared';
import { useNow } from './clock';
import { TicketButton } from './meal-forms';

const LOOK = {
  calm: { frame: 'border-ink', head: 'bg-ink text-canvas' },
  soon: { frame: 'border-gold', head: 'bg-gold text-night' },
  late: { frame: 'border-[#b3201b]', head: 'bg-[#b3201b] text-white' },
};

/** « 1 yassa poulet, sans piment »: the wish in bold. */
export function DishWords({ line }: { line: TicketLineDto }) {
  const words = dishWishes(line);
  return (
    <span className={line.removed ? 'line-through opacity-70' : ''}>
      <b>{line.quantity}</b> {line.label.toLowerCase()}
      {words && (
        <>
          , <b>{words}</b>
        </>
      )}
      {line.removed && <span className="sr-only"> (retiré)</span>}
    </span>
  );
}

/** The tickets on the wall of the kitchen, the oldest first. */
export function KitchenWall({
  tickets,
  warnMinutes,
  now: initial,
  organizationId,
  canMove,
  ready = false,
}: {
  tickets: KitchenTicketDto[];
  warnMinutes: number;
  now: string;
  organizationId: string;
  canMove: boolean;
  /** Cooked: waiting for someone to carry them. */
  ready?: boolean;
}) {
  const now = useNow(initial);
  return (
    <ul
      aria-label={ready ? 'Prêts' : 'À préparer'}
      className="grid gap-[12px] md:grid-cols-2 lg:grid-cols-3"
    >
      {tickets.map((ticket) => {
        const { elapsed, state } = dishTimer(ticket, now, warnMinutes);
        const look = LOOK[ready ? 'calm' : state];
        return (
          <li
            key={ticket.id}
            className={`flex flex-col self-start overflow-hidden rounded-[20px] border-3 ${look.frame}`}
          >
            <p
              className={`flex items-center justify-between gap-[10px] px-[14px] py-[8px] ${look.head}`}
            >
              <b className="metier-title min-w-0 truncate text-[1.375rem]">
                {ticket.name}
              </b>
              <span className="shrink-0 text-[1.0625rem] font-bold">
                {waitText(elapsed)}
                {!ready && state === 'late' && ', en retard'}
              </span>
            </p>
            <div className="flex items-end justify-between gap-[10px] px-[14px] py-[10px]">
              <ul className="min-w-0 text-[1.125rem] leading-[1.45] break-words">
                {ticket.lines.map((line, index) => (
                  <li key={index}>
                    <DishWords line={line} />
                  </li>
                ))}
              </ul>
              {canMove && (
                <TicketButton
                  organizationId={organizationId}
                  ticketId={ticket.id}
                  step={ready ? 'served' : 'ready'}
                  label={`${ticket.name} : ${ready ? 'servi' : 'prêt'}`}
                >
                  {ready ? 'Servi' : 'Prêt'}
                </TicketButton>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
