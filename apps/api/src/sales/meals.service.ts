import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  formatAmount,
  isOpenOrder,
  mealName,
  mealStateOf,
  orderTotals,
  RESTAURANT_DEFAULTS,
  roleHasPermission,
  type AddRoundInput,
  type CreateMealInput,
  type KitchenDto,
  type KitchenTicketDto,
  type MealDto,
  type MealService,
  type MealSummaryDto,
  type MoveMealInput,
  type OrderStatus,
  type RemoveTicketLineInput,
  type RestaurantSettingsDto,
  type TicketDto,
  type TicketStep,
  type TicketStepInput,
} from '@nagaw/shared';
import { sql, type Selectable } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import {
  conflict,
  invalid,
  notFound,
  toNumber,
  UUID_RE,
  type Executor,
} from '../catalog/catalog.errors.js';
import { ApiException } from '../common/api-exception.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { today } from '../common/today.js';
import { DatabaseService } from '../database/database.service.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../database/pg-errors.js';
import type {
  KitchenTicketsTable,
  StoredOrderLine,
  StoredTicketLine,
} from '../database/schema.js';
import { takeSequenceNumber } from '../database/sequences.js';

const MAX_ROUNDS = 50;

const mealNotFound = () => notFound('ORDER_NOT_FOUND', 'Repas introuvable.');
const ticketNotFound = () =>
  notFound('TICKET_NOT_FOUND', 'Bon de cuisine introuvable.');
const tableTaken = () =>
  conflict(
    'TABLE_TAKEN',
    'Cette table vient d’être prise. Ouvrez-la pour ajouter des plats.',
  );
const closed = () =>
  conflict('ORDER_CLOSED', 'Ce repas est déjà payé ou annulé.');

type TicketRow = Pick<
  Selectable<KitchenTicketsTable>,
  | 'id'
  | 'order_id'
  | 'position'
  | 'lines'
  | 'minutes'
  | 'sent_at'
  | 'ready_at'
  | 'served_at'
>;
const TICKET = [
  'id',
  'order_id',
  'position',
  'lines',
  'minutes',
  'sent_at',
  'ready_at',
  'served_at',
] as const;

const stepOf = (row: {
  ready_at: Date | null;
  served_at: Date | null;
}): TicketStep =>
  row.served_at ? 'served' : row.ready_at ? 'ready' : 'cooking';

const ticketDto = (row: TicketRow): TicketDto => ({
  id: row.id,
  position: row.position,
  step: stepOf(row),
  lines: row.lines.map((line) => ({
    productId: line.productId,
    label: line.label,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    spice: line.spice,
    side: line.side,
    note: line.note,
    removed: Boolean(line.removed),
  })),
  minutes: row.minutes,
  sentAt: row.sent_at.toISOString(),
  readyAt: row.ready_at?.toISOString() ?? null,
  servedAt: row.served_at?.toISOString() ?? null,
});

/** The bill: the same dish at the same price is one line. */
function billOf(tickets: readonly { lines: StoredTicketLine[] }[]) {
  const lines = new Map<string, StoredOrderLine>();
  for (const ticket of tickets)
    for (const line of ticket.lines) {
      if (line.removed) continue;
      const key = `${line.productId}|${line.unitPrice}`;
      const known = lines.get(key);
      const quantity = (known?.quantity ?? 0) + line.quantity;
      lines.set(key, {
        productId: line.productId,
        label: line.label,
        unit: line.unit,
        quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.unitPrice * quantity,
        note: '',
        service: line.service,
      });
    }
  return [...lines.values()];
}

/**
 * The meals of a restaurant (ADR-092): who sits where, what the kitchen
 * has. A meal is an order (ADR-072): its lines are the sum of its tickets,
 * its money stays with the orders.
 */
@Injectable()
export class MealsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async settings(
    executor: Executor,
    organizationId: string,
  ): Promise<RestaurantSettingsDto> {
    const row = await executor
      .selectFrom('app.restaurant_settings')
      .select(['dish_minutes', 'warn_minutes'])
      .where('organization_id', '=', organizationId)
      .executeTakeFirst();
    return row
      ? { dishMinutes: row.dish_minutes, warnMinutes: row.warn_minutes }
      : RESTAURANT_DEFAULTS;
  }

  // --- Reading --------------------------------------------------------------

  private async tickets(
    executor: Executor,
    organizationId: string,
    orderIds: string[],
  ): Promise<Map<string, TicketRow[]>> {
    const byOrder = new Map<string, TicketRow[]>();
    if (orderIds.length === 0) return byOrder;
    const rows = await executor
      .selectFrom('app.kitchen_tickets')
      .select(TICKET)
      .where('organization_id', '=', organizationId)
      .where('order_id', 'in', orderIds)
      .where('voided_at', 'is', null)
      .orderBy('position')
      .execute();
    for (const row of rows)
      byOrder.set(row.order_id, [...(byOrder.get(row.order_id) ?? []), row]);
    return byOrder;
  }

  /** What makes these orders meals; the others are not in the answer. */
  async ofOrders(
    executor: Executor,
    organizationId: string,
    orders: readonly {
      id: string;
      number: string;
      service: MealService | null;
    }[],
  ): Promise<Map<string, MealDto>> {
    const meals = orders.filter((order) => order.service !== null);
    if (meals.length === 0) return new Map();
    const ids = meals.map((order) => order.id);
    const [rows, tickets] = await Promise.all([
      executor
        .selectFrom('app.order_meals as m')
        .leftJoin('app.dining_tables as t', (join) =>
          join
            .onRef('t.organization_id', '=', 'm.organization_id')
            .onRef('t.id', '=', 'm.table_id'),
        )
        .select([
          'm.order_id',
          'm.table_id',
          'm.guests',
          'm.bill_asked_at',
          't.name as table_name',
        ])
        .where('m.organization_id', '=', organizationId)
        .where('m.order_id', 'in', ids)
        .execute(),
      this.tickets(executor, organizationId, ids),
    ]);
    const byOrder = new Map(rows.map((row) => [row.order_id, row]));
    return new Map(
      meals.map((order): [string, MealDto] => {
        const row = byOrder.get(order.id);
        const service = order.service!;
        const tableName = row?.table_name ?? null;
        return [
          order.id,
          {
            service,
            table:
              row?.table_id && tableName !== null
                ? { id: row.table_id, name: tableName }
                : null,
            guests: row?.guests ?? null,
            billAskedAt: row?.bill_asked_at?.toISOString() ?? null,
            name: mealName({ service, tableName, number: order.number }),
            tickets: (tickets.get(order.id) ?? []).map(ticketDto),
          },
        ];
      }),
    );
  }

  /** The meals that are not paid yet, oldest first. */
  async running(
    organizationId: string,
  ): Promise<{ tableId: string | null; meal: MealSummaryDto }[]> {
    const db = this.database.db;
    const orders = await db
      .selectFrom('app.orders as o')
      .leftJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 'o.organization_id')
          .onRef('c.id', '=', 'o.customer_id'),
      )
      .select([
        'o.id',
        'o.number',
        'o.service',
        'o.items_total',
        'o.delivery_fee',
        'o.created_at',
        'c.name as customer_name',
      ])
      .where('o.organization_id', '=', organizationId)
      .where('o.service', 'is not', null)
      .where('o.status', 'not in', ['delivered', 'cancelled'])
      .orderBy('o.created_at')
      .execute();
    if (orders.length === 0) return [];
    const [meals, payments] = await Promise.all([
      this.ofOrders(db, organizationId, orders),
      db
        .selectFrom('app.order_payments')
        .select(['order_id', 'kind', 'amount'])
        .where('organization_id', '=', organizationId)
        .where(
          'order_id',
          'in',
          orders.map((o) => o.id),
        )
        .execute(),
    ]);
    return orders.map((order) => {
      const meal = meals.get(order.id)!;
      const { total, remaining } = orderTotals({
        itemsTotal: toNumber(order.items_total),
        deliveryFee: toNumber(order.delivery_fee),
        payments: payments
          .filter((p) => p.order_id === order.id)
          .map((p) => ({ kind: p.kind, amount: toNumber(p.amount) })),
      });
      return {
        tableId: meal.table?.id ?? null,
        meal: {
          orderId: order.id,
          name: meal.name,
          service: meal.service,
          state: mealStateOf({
            billAskedAt: meal.billAskedAt,
            steps: meal.tickets.map((ticket) => ticket.step),
          }),
          guests: meal.guests,
          customerName: order.customer_name,
          total,
          remaining,
          startedAt: order.created_at.toISOString(),
        },
      };
    });
  }

  /** A meal paid before it is cooked stays in the kitchen. */
  async kitchen(organizationId: string): Promise<KitchenDto> {
    const db = this.database.db;
    const [settings, rows] = await Promise.all([
      this.settings(db, organizationId),
      db
        .selectFrom('app.kitchen_tickets as k')
        .innerJoin('app.orders as o', (join) =>
          join
            .onRef('o.organization_id', '=', 'k.organization_id')
            .onRef('o.id', '=', 'k.order_id'),
        )
        .leftJoin('app.order_meals as m', (join) =>
          join
            .onRef('m.organization_id', '=', 'k.organization_id')
            .onRef('m.order_id', '=', 'k.order_id'),
        )
        .leftJoin('app.dining_tables as t', (join) =>
          join
            .onRef('t.organization_id', '=', 'm.organization_id')
            .onRef('t.id', '=', 'm.table_id'),
        )
        .select([
          'k.id',
          'k.order_id',
          'k.position',
          'k.lines',
          'k.minutes',
          'k.sent_at',
          'k.ready_at',
          'k.served_at',
          'o.number',
          'o.service',
          't.name as table_name',
        ])
        .where('k.organization_id', '=', organizationId)
        .where('k.served_at', 'is', null)
        .where('k.voided_at', 'is', null)
        .where('o.status', '<>', 'cancelled')
        .orderBy('k.sent_at')
        .orderBy('k.id')
        .execute(),
    ]);
    const all = rows.map((row): KitchenTicketDto => ({
      ...ticketDto(row),
      orderId: row.order_id,
      name: mealName({
        service: row.service ?? 'takeaway',
        tableName: row.table_name,
        number: row.number,
      }),
    }));
    return {
      settings,
      cooking: all.filter((ticket) => ticket.step === 'cooking'),
      ready: all.filter((ticket) => ticket.step === 'ready'),
    };
  }

  /** Plates sent to the kitchen that day, per dish. */
  async sentOn(
    executor: Executor,
    organizationId: string,
    day: string,
    timezone: string,
  ): Promise<Map<string, number>> {
    const { rows } = await sql<{ product_id: string; sent: string }>`
      select line->>'productId' as product_id,
             sum((line->>'quantity')::numeric) as sent
      from app.kitchen_tickets k, jsonb_array_elements(k.lines) line
      where k.organization_id = ${organizationId}
        and k.voided_at is null
        and k.sent_at >= (${day}::date::timestamp at time zone ${timezone})
        and k.sent_at < ((${day}::date + 1)::timestamp at time zone ${timezone})
        and line->'removed' is null
      group by 1`.execute(executor);
    return new Map(rows.map((row) => [row.product_id, toNumber(row.sent)]));
  }

  /** Is someone at this table? A closed meal frees it on the way. */
  async busy(
    trx: Executor,
    organizationId: string,
    tableId: string,
  ): Promise<boolean> {
    await trx
      .updateTable('app.order_meals as m')
      .from('app.orders as o')
      .set({ released_at: new Date() })
      .whereRef('o.organization_id', '=', 'm.organization_id')
      .whereRef('o.id', '=', 'm.order_id')
      .where('m.organization_id', '=', organizationId)
      .where('m.table_id', '=', tableId)
      .where('m.released_at', 'is', null)
      .where('o.status', 'in', ['delivered', 'cancelled'])
      .execute();
    const row = await trx
      .selectFrom('app.order_meals')
      .select('order_id')
      .where('organization_id', '=', organizationId)
      .where('table_id', '=', tableId)
      .where('released_at', 'is', null)
      .executeTakeFirst();
    return Boolean(row);
  }

  // --- Sending --------------------------------------------------------------

  /** The dishes as the card has them now, checked against today's plates. */
  private async build(
    trx: Executor,
    organizationId: string,
    given: CreateMealInput['lines'],
    day: string,
    timezone: string,
  ): Promise<{ lines: StoredTicketLine[]; minutes: number }> {
    const ids = [...new Set(given.map((line) => line.productId))];
    // Locked: two waiters do not sell the same last plate.
    const dishes = await trx
      .selectFrom('app.dishes as d')
      .innerJoin('app.products as p', (join) =>
        join
          .onRef('p.organization_id', '=', 'd.organization_id')
          .onRef('p.id', '=', 'd.product_id'),
      )
      .select([
        'p.id',
        'p.name',
        'p.unit',
        'p.kind',
        'p.sale_price',
        'd.minutes',
        'd.portions',
        'd.finished',
        sql<string | null>`d.menu_day::text`.as('menu_day'),
      ])
      .where('d.organization_id', '=', organizationId)
      .where('d.product_id', 'in', ids)
      .where('d.on_menu', '=', true)
      .where('p.status', '=', 'active')
      .orderBy('d.product_id')
      .forUpdate('d')
      .execute();
    const byId = new Map(dishes.map((dish) => [dish.id, dish]));
    const [settings, sent] = await Promise.all([
      this.settings(trx, organizationId),
      this.sentOn(trx, organizationId, day, timezone),
    ]);
    const wanted = new Map<string, number>();
    const lines = given.map((line, index): StoredTicketLine => {
      const dish = byId.get(line.productId);
      if (!dish)
        throw invalid(
          `lines.${index}.productId`,
          'Ce plat n’est plus à la carte.',
        );
      const quantity = (wanted.get(dish.id) ?? 0) + line.quantity;
      wanted.set(dish.id, quantity);
      if (dish.menu_day === day) {
        const left =
          dish.portions === null
            ? null
            : Math.max(0, dish.portions - (sent.get(dish.id) ?? 0));
        if (dish.finished || left === 0)
          throw conflict(
            'DISH_FINISHED',
            `« ${dish.name} » est fini pour aujourd’hui.`,
          );
        if (left !== null && quantity > left)
          throw conflict(
            'DISH_FINISHED',
            `Il ne reste que ${left} ${left > 1 ? 'parts' : 'part'} de « ${dish.name} ».`,
          );
      }
      const unitPrice = toNumber(dish.sale_price);
      return {
        productId: dish.id,
        label: dish.name,
        unit: dish.unit,
        quantity: line.quantity,
        unitPrice,
        lineTotal: unitPrice * line.quantity,
        note: line.note,
        service: dish.kind === 'service',
        spice: line.spice,
        side: line.side,
      };
    });
    return {
      lines,
      minutes: Math.max(
        ...lines.map(
          (line) => byId.get(line.productId)!.minutes ?? settings.dishMinutes,
        ),
      ),
    };
  }

  private async shop(executor: Executor, organizationId: string) {
    return executor
      .selectFrom('app.organizations')
      .select(['timezone', 'trade', 'default_currency'])
      .where('id', '=', organizationId)
      .executeTakeFirstOrThrow();
  }

  async create(
    tenant: TenantContext,
    user: AuthContext,
    input: CreateMealInput,
    requestId: string | null,
  ): Promise<{ id: string; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    const previous = () =>
      this.database.db
        .selectFrom('app.orders')
        .select('id')
        .where('organization_id', '=', organizationId)
        .where('client_operation_id', '=', input.clientOperationId)
        .executeTakeFirst();
    const known = await previous();
    if (known) return { id: known.id, replayed: true };
    try {
      return await this.database.db.transaction().execute(async (trx) => {
        const shop = await this.shop(trx, organizationId);
        if (shop.trade !== 'restaurant')
          throw new ApiException(
            HttpStatus.FORBIDDEN,
            'TRADE_NOT_ALLOWED',
            'La salle et la cuisine sont réservées aux restaurants (Paramètres › Mon métier).',
          );
        if (input.tableId) {
          const table = await trx
            .selectFrom('app.dining_tables')
            .select('id')
            .where('organization_id', '=', organizationId)
            .where('id', '=', input.tableId)
            .where('archived_at', 'is', null)
            .forUpdate()
            .executeTakeFirst();
          if (!table) throw invalid('tableId', 'Table inconnue ou retirée.');
          if (await this.busy(trx, organizationId, input.tableId))
            throw tableTaken();
        }
        if (input.customerId) {
          const customer = await trx
            .selectFrom('app.customers')
            .select('status')
            .where('organization_id', '=', organizationId)
            .where('id', '=', input.customerId)
            .executeTakeFirst();
          if (customer?.status !== 'active')
            throw invalid('customerId', 'Client inconnu.');
        }
        const day = today(shop.timezone);
        const { lines, minutes } = await this.build(
          trx,
          organizationId,
          input.lines,
          day,
          shop.timezone,
        );
        const bill = billOf([{ lines }]);
        const itemsTotal = bill.reduce((sum, l) => sum + l.lineTotal, 0);
        const next = await takeSequenceNumber(
          trx,
          organizationId,
          'order',
          Number(day.slice(0, 4)),
        );
        const number = `C-${day.slice(0, 4)}-${String(next).padStart(4, '0')}`;
        const id = randomUUID();
        await trx
          .insertInto('app.orders')
          .values({
            id,
            organization_id: organizationId,
            number,
            customer_id: input.customerId,
            status: 'in_preparation',
            service: input.service,
            lines: JSON.stringify(bill),
            items_total: itemsTotal,
            due_on: day,
            fulfilment: input.service === 'delivery' ? 'delivery' : 'pickup',
            delivery_address: input.deliveryAddress,
            delivery_phone: input.deliveryPhone,
            delivery_fee: input.deliveryFee,
            note: input.note,
            client_operation_id: input.clientOperationId,
            created_by: user.userId,
          })
          .execute();
        await trx
          .insertInto('app.order_meals')
          .values({
            organization_id: organizationId,
            order_id: id,
            table_id: input.tableId,
            guests: input.guests,
          })
          .execute();
        await trx
          .insertInto('app.kitchen_tickets')
          .values({
            organization_id: organizationId,
            order_id: id,
            position: 1,
            lines: JSON.stringify(lines),
            minutes,
            client_operation_id: input.clientOperationId,
            created_by: user.userId,
          })
          .execute();
        await this.record(trx, tenant, user, 'meal.sent', id, requestId, {
          number,
          round: 1,
          total: itemsTotal + input.deliveryFee,
        });
        return { id, replayed: false };
      });
    } catch (error) {
      if (pgErrorCode(error) !== UNIQUE_VIOLATION) throw error;
      // Sent twice at once, or two waiters on the same table.
      const same = await previous();
      if (same) return { id: same.id, replayed: true };
      throw tableTaken();
    }
  }

  private record(
    trx: Executor,
    tenant: TenantContext,
    user: AuthContext,
    action: string,
    orderId: string,
    requestId: string | null,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record(trx, {
      organizationId: tenant.organizationId,
      actorType: 'user',
      actorId: user.userId,
      action,
      targetType: 'order',
      targetId: orderId,
      metadata,
      requestId,
    });
  }

  /** The meal, locked for a change; it must still run. */
  private async lock(
    trx: Executor,
    organizationId: string,
    id: string,
    open = true,
  ) {
    if (!UUID_RE.test(id)) throw mealNotFound();
    const order = await trx
      .selectFrom('app.orders')
      .select(['id', 'number', 'status', 'service', 'delivery_fee'])
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .where('service', 'is not', null)
      .forUpdate()
      .executeTakeFirst();
    if (!order) throw mealNotFound();
    if (open && !isOpenOrder(order.status)) throw closed();
    return order;
  }

  /** « Prêt » when the kitchen has nothing left for this meal. */
  private statusOf(
    current: OrderStatus,
    tickets: readonly { ready_at: Date | null; served_at: Date | null }[],
  ): OrderStatus {
    if (!isOpenOrder(current)) return current;
    if (tickets.some((ticket) => stepOf(ticket) === 'cooking'))
      return 'in_preparation';
    return current === 'out_for_delivery' ? current : 'ready';
  }

  async addRound(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: AddRoundInput,
    requestId: string | null,
  ): Promise<{ replayed: boolean }> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id, false);
      // The order is locked: the same round sent twice waits here.
      const known = await trx
        .selectFrom('app.kitchen_tickets')
        .select(['id', 'order_id'])
        .where('organization_id', '=', organizationId)
        .where('client_operation_id', '=', input.clientOperationId)
        .executeTakeFirst();
      if (known) {
        if (known.order_id !== id) throw mealNotFound();
        return { replayed: true };
      }
      if (!isOpenOrder(order.status)) throw closed();
      const shop = await this.shop(trx, organizationId);
      const { lines, minutes } = await this.build(
        trx,
        organizationId,
        input.lines,
        today(shop.timezone),
        shop.timezone,
      );
      const { last } = await trx
        .selectFrom('app.kitchen_tickets')
        .select((eb) => eb.fn.max('position').as('last'))
        .where('organization_id', '=', organizationId)
        .where('order_id', '=', id)
        .executeTakeFirstOrThrow();
      if (last >= MAX_ROUNDS)
        throw conflict(
          'TOO_MANY_ROUNDS',
          'Ce repas a trop de bons de cuisine : encaissez-le, puis ouvrez-en un autre.',
        );
      await trx
        .insertInto('app.kitchen_tickets')
        .values({
          organization_id: organizationId,
          order_id: id,
          position: last + 1,
          lines: JSON.stringify(lines),
          minutes,
          client_operation_id: input.clientOperationId,
          created_by: user.userId,
        })
        .execute();
      // They order again: the bill waits.
      await trx
        .updateTable('app.order_meals')
        .set({ bill_asked_at: null })
        .where('organization_id', '=', organizationId)
        .where('order_id', '=', id)
        .execute();
      const total = await this.refresh(trx, organizationId, order);
      await this.record(trx, tenant, user, 'meal.sent', id, requestId, {
        number: order.number,
        round: last + 1,
        total,
      });
      return { replayed: false };
    });
  }

  /** The lines, the total and the status, from the tickets. */
  private async refresh(
    trx: Executor,
    organizationId: string,
    order: { id: string; status: OrderStatus; delivery_fee: string },
  ): Promise<number> {
    const tickets =
      (await this.tickets(trx, organizationId, [order.id])).get(order.id) ?? [];
    const bill = billOf(tickets);
    if (bill.length === 0)
      throw conflict(
        'LAST_LINE',
        'C’est le dernier plat : annulez plutôt le repas.',
      );
    const itemsTotal = bill.reduce((sum, line) => sum + line.lineTotal, 0);
    await trx
      .updateTable('app.orders')
      .set({
        lines: JSON.stringify(bill),
        items_total: itemsTotal,
        status: this.statusOf(order.status, tickets),
      })
      .where('organization_id', '=', organizationId)
      .where('id', '=', order.id)
      .execute();
    return itemsTotal + toNumber(order.delivery_fee);
  }

  /** The ticket, once its meal is locked. */
  private async ticket(
    trx: Executor,
    organizationId: string,
    id: string,
    open: boolean,
  ) {
    if (!UUID_RE.test(id)) throw ticketNotFound();
    const found = await trx
      .selectFrom('app.kitchen_tickets')
      .select('order_id')
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!found) throw ticketNotFound();
    const order = await this.lock(trx, organizationId, found.order_id, open);
    const row = await trx
      .selectFrom('app.kitchen_tickets')
      .select(TICKET)
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .where('voided_at', 'is', null)
      .executeTakeFirst();
    if (!row || order.status === 'cancelled') throw ticketNotFound();
    return { order, row };
  }

  async setTicketStep(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    { step }: TicketStepInput,
    requestId: string | null,
  ): Promise<string> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const { order, row } = await this.ticket(trx, organizationId, id, false);
      const from = stepOf(row);
      if (from === step) return order.id;
      const now = new Date();
      await trx
        .updateTable('app.kitchen_tickets')
        .set({
          ready_at: step === 'cooking' ? null : (row.ready_at ?? now),
          served_at: step === 'served' ? now : null,
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      if (isOpenOrder(order.status))
        await this.refresh(trx, organizationId, order);
      await this.record(
        trx,
        tenant,
        user,
        'meal.ticket_step',
        order.id,
        requestId,
        { number: order.number, round: row.position, from, to: step },
      );
      return order.id;
    });
  }

  /** A dish they changed their mind about. */
  async removeLine(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    { line: index }: RemoveTicketLineInput,
    requestId: string | null,
  ): Promise<string> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const { order, row } = await this.ticket(trx, organizationId, id, true);
      const line = row.lines[index];
      if (!line) throw invalid('line', 'Plat introuvable sur ce bon.');
      if (line.removed) return order.id;
      // Cooked: it was paid for by the shop, a manager decides.
      if (
        stepOf(row) !== 'cooking' &&
        !roleHasPermission(tenant.role, 'orders.cancel')
      )
        throw new ApiException(
          HttpStatus.FORBIDDEN,
          'DISH_COOKED',
          'Ce plat est déjà prêt : seul le propriétaire ou un gérant peut le retirer.',
        );
      const lines = row.lines.map((l, i) =>
        i === index
          ? { ...l, removed: { by: user.userId, at: new Date().toISOString() } }
          : l,
      );
      await trx
        .updateTable('app.kitchen_tickets')
        .set({
          lines: JSON.stringify(lines),
          ...(lines.every((l) => l.removed) && { voided_at: new Date() }),
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      const total = await this.refresh(trx, organizationId, order);
      const paid = await this.paid(trx, organizationId, order.id);
      if (total < paid) {
        const shop = await this.shop(trx, organizationId);
        throw conflict(
          'ALREADY_PAID',
          `${formatAmount(paid, shop.default_currency)} sont déjà payés : le total ne peut pas être plus bas.`,
        );
      }
      await this.record(
        trx,
        tenant,
        user,
        'meal.line_removed',
        order.id,
        requestId,
        {
          number: order.number,
          round: row.position,
          dish: line.label,
          quantity: line.quantity,
          amount: line.lineTotal,
          cooked: stepOf(row) !== 'cooking',
        },
      );
      return order.id;
    });
  }

  private async paid(trx: Executor, organizationId: string, orderId: string) {
    const rows = await trx
      .selectFrom('app.order_payments')
      .select(['kind', 'amount'])
      .where('organization_id', '=', organizationId)
      .where('order_id', '=', orderId)
      .execute();
    return rows.reduce(
      (sum, p) => sum + (p.kind === 'deposit' ? 1 : -1) * toNumber(p.amount),
      0,
    );
  }

  /** Another table, one more person, « L’addition, s’il vous plaît ». */
  async change(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: MoveMealInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    try {
      await this.database.db.transaction().execute(async (trx) => {
        const order = await this.lock(trx, organizationId, id);
        if (order.service !== 'table' && (input.tableId || input.guests))
          throw invalid('tableId', 'Ce repas n’est pas à une table.');
        const meal = await trx
          .selectFrom('app.order_meals')
          .select(['table_id', 'bill_asked_at'])
          .where('organization_id', '=', organizationId)
          .where('order_id', '=', id)
          .executeTakeFirstOrThrow();
        if (input.tableId && input.tableId !== meal.table_id) {
          const table = await trx
            .selectFrom('app.dining_tables')
            .select('id')
            .where('organization_id', '=', organizationId)
            .where('id', '=', input.tableId)
            .where('archived_at', 'is', null)
            .forUpdate()
            .executeTakeFirst();
          if (!table) throw invalid('tableId', 'Table inconnue ou retirée.');
          if (await this.busy(trx, organizationId, input.tableId))
            throw tableTaken();
        }
        await trx
          .updateTable('app.order_meals')
          .set({
            ...(input.tableId && { table_id: input.tableId }),
            ...(input.guests && { guests: input.guests }),
            ...(input.billAsked !== undefined && {
              bill_asked_at: input.billAsked
                ? (meal.bill_asked_at ?? new Date())
                : null,
            }),
          })
          .where('organization_id', '=', organizationId)
          .where('order_id', '=', id)
          .execute();
        await this.record(trx, tenant, user, 'meal.changed', id, requestId, {
          number: order.number,
          ...input,
        });
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) throw tableTaken();
      throw error;
    }
  }

  /** Paid or cancelled, in the transaction that closes the order. */
  async close(
    trx: Executor,
    organizationId: string,
    orderId: string,
    how: 'paid' | 'cancelled',
  ): Promise<void> {
    const now = new Date();
    await trx
      .updateTable('app.order_meals')
      .set({ released_at: now })
      .where('organization_id', '=', organizationId)
      .where('order_id', '=', orderId)
      .execute();
    const open = trx
      .updateTable('app.kitchen_tickets')
      .where('organization_id', '=', organizationId)
      .where('order_id', '=', orderId)
      .where('voided_at', 'is', null);
    if (how === 'cancelled')
      // Nothing is cooked for nobody; what was cooked stays counted.
      await open
        .set({ voided_at: now })
        .where('ready_at', 'is', null)
        .execute();
    else
      // What was ready is on the table; what is not is still cooked.
      await open
        .set({ served_at: now })
        .where('ready_at', 'is not', null)
        .where('served_at', 'is', null)
        .execute();
  }
}
