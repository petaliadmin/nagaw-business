import {
  WORKSHOP_STEP_LABELS,
  WORKSHOP_STEPS,
  type OrderDto,
  type WorkshopStep,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { orderPerson } from '@/lib/orders';
import { dayWord, hourWords, lateWords, outfitWords } from '@/lib/workshop';
import { TradePageTitle } from '../page-title';
import {
  ActionBar,
  ChipLink,
  ChipRow,
  TRADE_ACTION,
  TradeNote,
  TradeRow,
  TradeTag,
} from '../parts';
import { TradeIcon } from '../trade-icon';
import { OutfitArt } from './outfit';
import { PrintBoard } from './print-board';

const IN_WORDS: Record<WorkshopStep, string> = {
  measures: 'À couper',
  cutting: 'À la coupe',
  sewing: 'En couture',
  ready: 'Prêtes',
};
const COUNT = (count: number) => `${count} tenue${count > 1 ? 's' : ''}`;

/** What cannot wait about an outfit: late, a fitting, or ready. */
function StateTag({
  order,
  today,
  full = false,
}: {
  order: OrderDto;
  today: string;
  /** On a computer: with the hour, or the days of delay. */
  full?: boolean;
}) {
  if (order.step === 'ready') return <TradeTag tone="success">Prête</TradeTag>;
  if (order.late)
    return (
      <TradeTag tone="danger">
        {lateWords(order.dueOn, today)}
        {full && ' de retard'}
      </TradeTag>
    );
  const { fitting } = order;
  if (fitting && fitting.on <= today)
    return (
      <TradeTag tone="warning">
        Essayage{full && fitting.time ? ` ${hourWords(fitting.time)}` : ''}
      </TradeTag>
    );
  return null;
}

const left = (order: OrderDto, money: (value: number) => string) =>
  order.remaining > 0 ? `Reste ${money(order.remaining)}` : 'Tout est payé';

function PhoneCard({
  order,
  today,
  money,
}: {
  order: OrderDto;
  today: string;
  money: (value: number) => string;
}) {
  return (
    <Link
      href={`/espace/commandes/${order.id}`}
      prefetch={false}
      className="flex items-center gap-[12px] rounded-[18px] border-2 border-line px-[12px] py-[11px]"
    >
      <OutfitArt color={order.lines[0]?.fabric?.color} />
      <span className="min-w-0 flex-1">
        <b className="block text-[1.125rem] break-words">
          {orderPerson(order).name}
        </b>
        <span className="block text-[0.9375rem] leading-[1.35] text-ink-muted">
          {outfitWords(order)}
          <br />
          {left(order, money)}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-[6px] text-[0.9375rem] font-bold">
        {order.late && order.step !== 'ready'
          ? 'En retard'
          : dayWord(order.dueOn, today)}
        <StateTag order={order} today={today} />
      </span>
    </Link>
  );
}

function BoardCard({
  order,
  today,
  money,
}: {
  order: OrderDto;
  today: string;
  money: (value: number) => string;
}) {
  return (
    <Link
      href={`/espace/commandes/${order.id}`}
      prefetch={false}
      className="flex gap-[12px] rounded-[18px] bg-canvas p-[14px] hover:shadow-[inset_0_0_0_2px_var(--ink)]"
    >
      <OutfitArt color={order.lines[0]?.fabric?.color} />
      <span className="min-w-0 flex-1">
        <b className="block text-[1.125rem] break-words">
          {orderPerson(order).name}
        </b>
        <span className="block text-[0.9375rem] leading-[1.35] text-ink-muted">
          {outfitWords(order)}
        </span>
        <span className="mt-[9px] flex flex-wrap items-center justify-between gap-[6px] text-[0.9375rem] font-bold">
          {order.remaining > 0 ? money(order.remaining) : 'Payé'}
          {order.late || order.step === 'ready' || order.fitting ? (
            <StateTag order={order} today={today} full />
          ) : null}
          {!order.late &&
            order.step !== 'ready' &&
            !(order.fitting && order.fitting.on <= today) && (
              <TradeTag tone="neutral">{dayWord(order.dueOn, today)}</TradeTag>
            )}
        </span>
      </span>
    </Link>
  );
}

export type OrdersView = 'atelier' | 'essayages' | 'terminees';

/**
 * « Commandes » of a workshop (ADR-087): on a phone one step at a time, on
 * a computer the four side by side, as on the wall of the workshop.
 */
export function WorkshopOrders({
  view,
  orders,
  step: asked,
  today,
  money,
  canTake,
}: {
  view: OrdersView;
  orders: OrderDto[];
  step: WorkshopStep | null;
  today: string;
  money: (value: number) => string;
  canTake: boolean;
}) {
  const waiting = orders.filter((order) => order.status === 'to_confirm');
  const outfits = orders.filter((order) => order.step !== null);
  const at = (step: WorkshopStep) =>
    outfits.filter((order) => order.step === step);
  const step =
    asked ??
    (at('sewing').length > 0
      ? 'sewing'
      : (WORKSHOP_STEPS.find((s) => at(s).length > 0) ?? 'measures'));
  const shown = at(step);
  const late = outfits.filter(
    (order) => order.late && order.step !== 'ready',
  )[0];
  const due = outfits.reduce((sum, order) => sum + order.remaining, 0);
  const take = canTake && (
    <Link href="/espace/commandes/nouvelle" className={TRADE_ACTION}>
      <TradeIcon name="plus" stroke={2.6} />
      Prendre une commande
    </Link>
  );
  const fittings = outfits
    .filter((order) => order.fitting && order.step !== 'ready')
    .sort((a, b) =>
      `${a.fitting!.on} ${a.fitting!.time ?? ''}`.localeCompare(
        `${b.fitting!.on} ${b.fitting!.time ?? ''}`,
      ),
    );

  let content: ReactNode;
  if (view === 'essayages')
    content =
      fittings.length === 0 ? (
        <p className="py-[14px] text-[1.0625rem]">
          Aucun essayage prévu. Donnez-en un depuis une commande.
        </p>
      ) : (
        <ul aria-label="Essayages">
          {fittings.map((order) => {
            const { on, time } = order.fitting!;
            return (
              <li key={order.id}>
                <Link
                  href={`/espace/commandes/${order.id}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    lead={<OutfitArt color={order.lines[0]?.fabric?.color} />}
                    title={orderPerson(order).name}
                    detail={outfitWords(order)}
                  >
                    <span className="flex flex-col items-end gap-[3px]">
                      {time ? hourWords(time) : dayWord(on, today)}
                      {on < today ? (
                        <TradeTag tone="danger">Passé</TradeTag>
                      ) : (
                        time && (
                          <TradeTag tone={on === today ? 'warning' : 'neutral'}>
                            {dayWord(on, today)}
                          </TradeTag>
                        )
                      )}
                    </span>
                  </TradeRow>
                </Link>
              </li>
            );
          })}
        </ul>
      );
  else if (view === 'terminees')
    content =
      orders.length === 0 ? (
        <p className="py-[14px] text-[1.0625rem]">
          Les tenues remises apparaîtront ici.
        </p>
      ) : (
        <ul aria-label="Commandes terminées">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/espace/commandes/${order.id}`}
                prefetch={false}
                className="block"
              >
                <TradeRow
                  lead={<OutfitArt color={order.lines[0]?.fabric?.color} />}
                  title={orderPerson(order).name}
                  detail={outfitWords(order)}
                >
                  <span className="flex flex-col items-end gap-[3px]">
                    {money(order.total)}
                    <TradeTag
                      tone={order.status === 'cancelled' ? 'danger' : 'success'}
                    >
                      {order.status === 'cancelled' ? 'Annulée' : 'Remise'}
                    </TradeTag>
                  </span>
                </TradeRow>
              </Link>
            </li>
          ))}
        </ul>
      );
  else
    content = (
      <>
        <div className="flex flex-col gap-[14px] md:hidden print:hidden">
          <ChipRow label="Étapes de l’atelier">
            {WORKSHOP_STEPS.map((value) => (
              <ChipLink
                key={value}
                href={`/espace/commandes?etape=${value}`}
                chosen={value === step}
              >
                {WORKSHOP_STEP_LABELS[value]} {at(value).length}
              </ChipLink>
            ))}
          </ChipRow>
          <div className="flex items-baseline justify-between">
            <h2 className="text-[1.0625rem] font-bold">{IN_WORDS[step]}</h2>
            <span className="text-[0.9375rem] text-ink-muted">
              {COUNT(shown.length)}
            </span>
          </div>
          {shown.length === 0 ? (
            <p className="text-[1.0625rem]">Aucune tenue à cette étape.</p>
          ) : (
            <ul
              aria-label={IN_WORDS[step]}
              className="flex flex-col gap-[10px]"
            >
              {shown.map((order) => (
                <li key={order.id}>
                  <PhoneCard order={order} today={today} money={money} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="hidden grid-cols-2 gap-[14px] md:grid xl:grid-cols-4 print:grid">
          {WORKSHOP_STEPS.map((value) => {
            const list = at(value);
            return (
              <section
                key={value}
                aria-labelledby={`board-${value}`}
                className="flex flex-col gap-[12px] rounded-[18px] bg-trade-card p-[14px]"
              >
                <div className="flex items-baseline justify-between">
                  <h2
                    id={`board-${value}`}
                    className="metier-title text-[1.375rem]"
                  >
                    {WORKSHOP_STEP_LABELS[value]}{' '}
                    <span className="text-ink-muted">{list.length}</span>
                  </h2>
                  <b>{money(list.reduce((s, o) => s + o.remaining, 0))}</b>
                </div>
                {list.map((order) => (
                  <BoardCard
                    key={order.id}
                    order={order}
                    today={today}
                    money={money}
                  />
                ))}
              </section>
            );
          })}
        </div>
        {late && (
          <Link
            href={`/espace/commandes/${late.id}`}
            prefetch={false}
            className="print:hidden"
          >
            <TradeNote tone="danger" icon="cross">
              {orderPerson(late).name} attend depuis{' '}
              {lateWords(late.dueOn, today)}. Prévenez du nouveau jour.
            </TradeNote>
          </Link>
        )}
      </>
    );

  return (
    <div className="flex flex-col gap-[14px] md:gap-[18px]">
      <div className="flex-wrap items-center gap-[12px] max-md:contents md:flex">
        <TradePageTitle>
          {view === 'essayages' ? 'Essayages' : 'Commandes'}
        </TradePageTitle>
        {take && (
          <div className="hidden md:block print:hidden [&>a]:h-[50px] [&>a]:rounded-[18px] [&>a]:px-[20px] [&>a]:text-[1.125rem]">
            {take}
          </div>
        )}
        {view === 'atelier' && <PrintBoard />}
        {view === 'atelier' && (
          <p className="ml-auto hidden text-[1.0625rem] font-semibold md:block print:block">
            {COUNT(outfits.length)}, {money(due)} à recevoir
          </p>
        )}
      </div>
      {view === 'atelier' && waiting.length > 0 && (
        <section aria-label="À confirmer" className="print:hidden">
          <TradeNote tone="warning" icon="bell">
            {waiting.length} commande{waiting.length > 1 ? 's' : ''} de votre
            vitrine à confirmer.
          </TradeNote>
          <ul>
            {waiting.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/espace/commandes/${order.id}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={orderPerson(order).name}
                    detail={outfitWords(order)}
                  >
                    <TradeTag tone="warning">Répondre</TradeTag>
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {content}
      <div className="print:hidden">
        <ChipRow label="Autres commandes">
          <ChipLink href="/espace/commandes" chosen={view === 'atelier'}>
            À l’atelier
          </ChipLink>
          <ChipLink
            href="/espace/commandes?vue=essayages"
            chosen={view === 'essayages'}
          >
            Essayages
          </ChipLink>
          <ChipLink
            href="/espace/commandes?vue=terminees"
            chosen={view === 'terminees'}
          >
            Terminées
          </ChipLink>
        </ChipRow>
      </div>
      {take && (
        <>
          <div aria-hidden className="h-[72px] shrink-0 md:hidden" />
          <ActionBar className="md:hidden">{take}</ActionBar>
        </>
      )}
    </div>
  );
}
