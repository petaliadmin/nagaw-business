import {
  hoursText,
  minutesOf,
  timeOf,
  type OrderDto,
  type SalonSettingsDto,
  type StaffDto,
} from '@nagaw/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { orderPerson } from '@/lib/orders';
import {
  addDays,
  currentAppointment,
  freeText,
  layDay,
  longDay,
  mondayOf,
  servicesWords,
  slotWords,
} from '@/lib/salon';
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

export type AgendaView = 'jour' | 'semaine' | 'coiffeuse';

const agendaPath = (params: Record<string, string | null | undefined>) => {
  const query = new URLSearchParams(
    Object.entries(params).filter((entry): entry is [string, string] =>
      Boolean(entry[1]),
    ),
  );
  return `/espace/commandes${query.size > 0 ? `?${query}` : ''}`;
};

/** An hour on the grid; more when a short service must stay easy to touch. */
const HOUR = 76;
const SHORTEST = 48;
const GAP = 4;

/** The hours of one day, one column per person of the team. */
function DayGrid({
  day,
  orders,
  staff,
  settings,
  freeFrom,
  now,
  money,
  canTake,
}: {
  day: string;
  orders: OrderDto[];
  staff: StaffDto[];
  settings: SalonSettingsDto;
  freeFrom: number | null;
  now: string;
  money: (value: number) => string;
  canTake: boolean;
}) {
  const { from, to, columns } = layDay(
    orders,
    staff,
    settings,
    canTake ? freeFrom : null,
  );
  const shortest = Math.min(
    60,
    ...columns.flatMap((column) =>
      [...column.cards, ...column.free].map((slot) => slot.minutes),
    ),
  );
  const hour = Math.min(240, Math.max(HOUR, (SHORTEST * 60) / shortest));
  const top = (minutes: number) => ((minutes - from) / 60) * hour;
  const height = (minutes: number) => (minutes / 60) * hour - GAP;
  const current = currentAppointment(orders, now);
  const hours = Array.from(
    { length: (to - from) / 60 + 1 },
    (_, index) => from + index * 60,
  );
  return (
    <div className="-mx-[16px] overflow-x-auto px-[16px] md:mx-0 md:px-0">
      <div
        className="grid gap-x-[8px]"
        style={{
          gridTemplateColumns: `36px repeat(${columns.length}, minmax(136px, 1fr))`,
        }}
      >
        <span />
        {columns.map((column) => (
          <h2
            key={column.staffId ?? 'personne'}
            className="truncate pb-[10px] text-[1.0625rem] font-bold"
          >
            {column.name}
          </h2>
        ))}
        <div
          className="relative col-span-full"
          style={{ height: top(to) + 24 }}
        >
          {hours.map((minutes) => (
            <div
              key={minutes}
              aria-hidden
              className="absolute inset-x-0 flex items-center gap-[8px]"
              style={{ top: top(minutes) }}
            >
              <span className="w-[36px] text-[0.9375rem] leading-none whitespace-nowrap text-ink-muted">
                {hoursText(timeOf(minutes))}
              </span>
              <span className="h-px flex-1 bg-line" />
            </div>
          ))}
          <div
            className="absolute top-[7px] right-0 bottom-0 left-[44px] grid gap-x-[8px]"
            style={{
              gridTemplateColumns: `repeat(${columns.length}, minmax(136px, 1fr))`,
            }}
          >
            {columns.map((column) => (
              <ul
                key={column.staffId ?? 'personne'}
                aria-label={column.name}
                className="relative"
              >
                {[
                  ...column.cards.map((card) => ({ ...card, free: false })),
                  ...column.free.map((slot) => ({
                    ...slot,
                    free: true,
                    order: null,
                    lane: 0,
                  })),
                ]
                  .sort((a, b) => a.start - b.start)
                  .map(({ order, start, minutes, lane }) => {
                    const width = order ? 100 / column.lanes : 100;
                    const lit = order !== null && order.id === current?.id;
                    const box = {
                      top: top(start),
                      height: height(minutes),
                      left: `${lane * width}%`,
                      width: `calc(${width}% - ${column.lanes > 1 && order ? 2 : 0}px)`,
                    };
                    const card =
                      'absolute block overflow-hidden rounded-[18px] px-[10px] py-[5px] text-[0.9375rem] leading-[1.25]';
                    return (
                      <li key={order?.id ?? `libre-${start}`}>
                        {order ? (
                          <Link
                            href={`/espace/commandes/${order.id}`}
                            prefetch={false}
                            style={box}
                            className={`${card} ${
                              lit
                                ? 'on-night bg-trade text-white'
                                : 'bg-[color-mix(in_srgb,var(--trade)_22%,white)] text-ink'
                            }`}
                          >
                            <span className="sr-only">
                              {slotWords(timeOf(start), minutes)},{' '}
                            </span>
                            <b className="block truncate text-[1rem]">
                              {orderPerson(order).name}
                            </b>
                            <span className="block">
                              {servicesWords(order)}
                            </span>
                            <span className="block">
                              {order.salonStep === 'paid'
                                ? 'Payé'
                                : order.salonStep === 'arrived'
                                  ? 'Elle est là'
                                  : money(order.total)}
                            </span>
                          </Link>
                        ) : (
                          <Link
                            href={`/espace/commandes/nouvelle?${new URLSearchParams(
                              {
                                jour: day,
                                heure: timeOf(start),
                                ...(column.staffId && {
                                  coiffeuse: column.staffId,
                                }),
                              },
                            )}`}
                            prefetch={false}
                            style={box}
                            className={`${card} border-2 border-dashed border-trade bg-canvas text-trade-link`}
                          >
                            <b
                              className={`text-[1rem] ${height(minutes) < 60 ? 'mr-[6px]' : 'block'}`}
                            >
                              Libre
                            </b>
                            <span className="sr-only">
                              {' '}
                              à {hoursText(timeOf(start))},{' '}
                            </span>
                            {freeText(minutes)}
                          </Link>
                        )}
                      </li>
                    );
                  })}
              </ul>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Seven days, one under the other, side by side on a computer. */
function Week({
  days,
  orders,
  today,
  withStaff,
}: {
  days: string[];
  orders: OrderDto[];
  today: string;
  withStaff: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-[14px] md:grid-cols-2 xl:grid-cols-4">
      {days.map((day) => {
        const list = orders
          .filter((order) => order.dueOn === day && order.salonStep !== null)
          .sort((a, b) => (a.dueTime ?? '').localeCompare(b.dueTime ?? ''));
        return (
          <section
            key={day}
            aria-labelledby={`jour-${day}`}
            className="flex flex-col rounded-[18px] bg-trade-card p-[14px]"
          >
            <h2 id={`jour-${day}`} className="text-[1.0625rem] font-bold">
              <Link
                href={agendaPath({ jour: day })}
                prefetch={false}
                className="flex min-h-[44px] items-center justify-between gap-[8px]"
              >
                {longDay(day)}
                {day === today && (
                  <TradeTag tone="warning">Aujourd’hui</TradeTag>
                )}
              </Link>
            </h2>
            {list.length === 0 ? (
              <p className="text-ink-muted">Rien de prévu.</p>
            ) : (
              <ul>
                {list.map((order) => (
                  <li key={order.id}>
                    <Link
                      href={`/espace/commandes/${order.id}`}
                      prefetch={false}
                      className="block"
                    >
                      <TradeRow
                        title={orderPerson(order).name}
                        detail={`${servicesWords(order)}${withStaff && order.staff ? `, avec ${order.staff.name}` : ''}`}
                      >
                        <span className="flex flex-col items-end gap-[3px]">
                          {order.dueTime
                            ? hoursText(order.dueTime)
                            : 'Sans heure'}
                          {order.salonStep === 'paid' && (
                            <TradeTag tone="success">Payé</TradeTag>
                          )}
                        </span>
                      </TradeRow>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Answered or finished first: from the storefront, or of a past day. */
function Waiting({ orders }: { orders: OrderDto[] }) {
  const asked = orders.filter((order) => order.status === 'to_confirm');
  const late = orders.filter((order) => order.salonStep !== null && order.late);
  if (asked.length + late.length === 0) return null;
  return (
    <section aria-label="À traiter">
      {asked.length > 0 && (
        <TradeNote tone="warning" icon="bell">
          {asked.length} demande{asked.length > 1 ? 's' : ''} de votre vitrine à
          confirmer.
        </TradeNote>
      )}
      <ul>
        {[...asked, ...late].slice(0, 5).map((order) => (
          <li key={order.id}>
            <Link
              href={`/espace/commandes/${order.id}`}
              prefetch={false}
              className="block"
            >
              <TradeRow
                title={orderPerson(order).name}
                detail={`${servicesWords(order)}, ${longDay(order.dueOn).toLowerCase()}`}
              >
                <TradeTag tone="warning">
                  {order.status === 'to_confirm' ? 'Répondre' : 'À terminer'}
                </TradeTag>
              </TradeRow>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** « Agenda » of a salon (ADR-089): a day by person, a week, one person. */
export function SalonAgenda({
  view,
  day,
  staffId,
  today,
  now,
  orders,
  open,
  staff,
  settings,
  money,
  canTake,
}: {
  view: AgendaView;
  day: string;
  /** Whose week, in « Par coiffeuse ». */
  staffId: string | null;
  today: string;
  /** « 14:05 », in the shop. */
  now: string;
  /** Of the day, or of the week of that day. */
  orders: OrderDto[];
  open: OrderDto[];
  staff: StaffDto[];
  settings: SalonSettingsDto;
  money: (value: number) => string;
  canTake: boolean;
}) {
  const active = staff.filter((person) => person.status === 'active');
  const person = staff.find((p) => p.id === staffId) ?? active[0] ?? null;
  const monday = mondayOf(day);
  const step = view === 'jour' ? 1 : 7;
  const link = (to: string) =>
    agendaPath({
      vue: view === 'jour' ? null : view,
      coiffeuse: view === 'coiffeuse' ? person?.id : null,
      jour: to === today ? null : to,
    });
  const take = canTake && (
    <Link
      href={`/espace/commandes/nouvelle${view === 'jour' && day > today ? `?jour=${day}` : ''}`}
      className={TRADE_ACTION}
    >
      <TradeIcon name="plus" stroke={2.6} />
      Prendre un rendez-vous
    </Link>
  );
  const shown =
    view === 'coiffeuse'
      ? orders.filter((order) => order.staff?.id === person?.id)
      : orders;
  // The next half hour: an hour that has passed is no longer free.
  const freeFrom =
    day > today ? 0 : day < today ? null : Math.ceil(minutesOf(now) / 30) * 30;
  const untimed = shown.filter(
    (order) => order.salonStep !== null && !order.dueTime,
  );

  let content: ReactNode;
  if (view === 'jour')
    content = (
      <>
        {untimed.length > 0 && (
          <ul aria-label="Sans heure">
            {untimed.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/espace/commandes/${order.id}`}
                  prefetch={false}
                  className="block"
                >
                  <TradeRow
                    title={orderPerson(order).name}
                    detail={servicesWords(order)}
                  >
                    <TradeTag tone="warning">Sans heure</TradeTag>
                  </TradeRow>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <DayGrid
          day={day}
          orders={shown}
          staff={staff}
          settings={settings}
          freeFrom={freeFrom}
          now={day === today ? now : '00:00'}
          money={money}
          canTake={canTake}
        />
      </>
    );
  else
    content = (
      <>
        {view === 'coiffeuse' && active.length > 0 && (
          <ChipRow label="Coiffeuses">
            {active.map((p) => (
              <ChipLink
                key={p.id}
                href={agendaPath({
                  vue: 'coiffeuse',
                  coiffeuse: p.id,
                  jour: day === today ? null : day,
                })}
                chosen={p.id === person?.id}
              >
                {p.name}
              </ChipLink>
            ))}
          </ChipRow>
        )}
        {view === 'coiffeuse' && !person ? (
          <p className="text-[1.0625rem]">
            Ajoutez votre équipe dans « Équipe » : chacune aura sa colonne.
          </p>
        ) : (
          <Week
            days={Array.from({ length: 7 }, (_, i) => addDays(monday, i))}
            orders={shown}
            today={today}
            withStaff={view === 'semaine'}
          />
        )}
      </>
    );

  const arrow =
    'flex size-[48px] shrink-0 items-center justify-center rounded-[24px] hover:bg-trade-card';
  const unit = view === 'jour' ? 'Jour' : 'Semaine';
  return (
    <div className="flex flex-col gap-[14px]">
      <div className="flex-wrap items-center gap-[12px] max-md:contents md:flex">
        <TradePageTitle>Agenda</TradePageTitle>
        {take && (
          <div className="hidden md:block [&>a]:h-[50px] [&>a]:rounded-[18px] [&>a]:px-[20px] [&>a]:text-[1.125rem]">
            {take}
          </div>
        )}
      </div>
      <ChipRow label="Vue de l’agenda">
        {(
          [
            ['jour', 'Jour'],
            ['semaine', 'Semaine'],
            ['coiffeuse', 'Par coiffeuse'],
          ] as const
        ).map(([value, label]) => (
          <ChipLink
            key={value}
            href={agendaPath({
              vue: value === 'jour' ? null : value,
              jour: day === today ? null : day,
            })}
            chosen={value === view}
          >
            {label}
          </ChipLink>
        ))}
        {day !== today && (
          <ChipLink href={link(today)} chosen={false}>
            Aujourd’hui
          </ChipLink>
        )}
      </ChipRow>
      <nav
        aria-label="Changer de jour"
        className="flex items-center justify-between gap-[4px] md:justify-start"
      >
        <Link
          href={link(addDays(day, -step))}
          prefetch={false}
          aria-label={`${unit} d’avant`}
          className={arrow}
        >
          <TradeIcon name="back" stroke={2.8} />
        </Link>
        <p className="metier-title text-center text-[1.375rem]">
          {view === 'jour'
            ? longDay(day)
            : `Semaine du ${longDay(monday).split(' ').slice(1).join(' ')}`}
        </p>
        <Link
          href={link(addDays(day, step))}
          prefetch={false}
          aria-label={`${unit} d’après`}
          className={arrow}
        >
          <TradeIcon name="back" stroke={2.8} className="rotate-180" />
        </Link>
      </nav>
      <Waiting orders={open} />
      {content}
      {take && (
        <>
          <div aria-hidden className="h-[72px] shrink-0 md:hidden" />
          <ActionBar className="md:hidden">{take}</ActionBar>
        </>
      )}
    </div>
  );
}
