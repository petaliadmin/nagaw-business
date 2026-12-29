import { createHash, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  alwaysTakesOrders,
  declineReasonText,
  formatAmount,
  formatQuantity,
  isOpenOrder,
  storefrontDueOnAllowed,
  type AcceptOrderInput,
  type DeclineOrderInput,
  type RescheduleOrderInput,
  orderLineTotal,
  orderTotals,
  roleHasPermission,
  type AppointmentInput,
  type CancelOrderInput,
  commissionOf,
  DEFAULT_DURATION,
  hoursText,
  minutesOf,
  overlaps,
  salonStepOf,
  type SalonStepInput,
  timeOf,
  type CreateOrderInput,
  type CreateSaleInput,
  type DeliverOrderInput,
  type OrderDepositInput,
  type MealDto,
  type OrderDto,
  type OrderLineInput,
  type OrderLinesInput,
  type OrderListQuery,
  type OrdersSummaryDto,
  type OrderStatusInput,
  type OrderEventDto,
  type OrderPhotoDto,
  type PaymentInput,
  type SetFittingInput,
  UNITS,
  worksiteStepOf,
  isPriced,
  REPAIR_TO_PRICE,
  repairStepOf,
  type RepairAccessory,
  workshopStepOf,
  type WorkshopStepInput,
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
import type {
  OrderPaymentsTable,
  OrdersTable,
  StoredOrderLine,
} from '../database/schema.js';
import { takeSequenceNumber } from '../database/sequences.js';
import { CustomersService } from './customers.service.js';
import { SalesService } from './sales.service.js';
import { MealsService } from './meals.service.js';
import { StockMovesService } from './stock-moves.service.js';
import { WorksitesService } from './worksites.service.js';

const orderNotFound = () =>
  notFound('ORDER_NOT_FOUND', 'Commande introuvable.');
const toConfirm = () =>
  conflict(
    'ORDER_TO_CONFIRM',
    'Cette commande vient de la vitrine : acceptez-la ou refusez-la d’abord.',
  );
const notToConfirm = () =>
  conflict(
    'ORDER_NOT_TO_CONFIRM',
    'Cette commande n’attend plus de confirmation.',
  );
const byTheKitchen = () =>
  conflict('MEAL_BY_KITCHEN', 'Un repas change depuis la salle ou la cuisine.');
const closed = () =>
  conflict(
    'ORDER_CLOSED',
    'Cette commande est déjà remise ou annulée : elle ne change plus.',
  );

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/**
 * The link of an order taken at the counter (ADR-088): derived from its
 * operation id (122 random bits) and its own id, as for the storefront.
 * Only its sha256 is found by the public page.
 */
const trackingToken = (clientOperationId: string, orderId: string) =>
  sha256(`order-tracking:${clientOperationId}:${orderId}`).slice(0, 40);

/** Orders shown at once in the list of those already closed. */
const CLOSED_SHOWN = 100;
/** An agenda of some weeks, for a busy salon. */
const ALL_SHOWN = 1000;

type OrderRow = Selectable<OrdersTable> & {
  due_day: string;
  fitting_day: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  staff_name: string | null;
  quote_number: string | null;
  quote_subject: string | null;
  repair_device: string | null;
  repair_imei: string | null;
  repair_problem: string | null;
  repair_accessories: RepairAccessory[] | null;
  repair_backup: boolean | null;
  repair_technician: string | null;
  repair_step: 'diagnosis' | 'repair' | null;
  repair_warranty: boolean | null;
  repair_accepted_total: string | null;
  repair_accepted_at: Date | null;
  repair_accepted_by: 'link' | 'shop' | null;
};

/**
 * Customer orders, phase 1 (ADR-072). Total, paid and what is left are
 * computed from the lines and the payments, never stored; the handover
 * records an ordinary sale, in the same transaction as the order closes.
 */
@Injectable()
export class OrdersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly sales: SalesService,
    private readonly customers: CustomersService,
    private readonly stock: StockMovesService,
    private readonly worksites: WorksitesService,
    private readonly meals: MealsService,
  ) {}

  private async shop(executor: Executor, organizationId: string) {
    return executor
      .selectFrom('app.organizations')
      .select([
        'timezone',
        'default_currency',
        'orders_enabled',
        'order_ready_reminder_days',
        'offer',
        'trade',
      ])
      .where('id', '=', organizationId)
      .executeTakeFirstOrThrow();
  }

  private baseQuery(executor: Executor, organizationId: string) {
    return (
      executor
        .selectFrom('app.orders as o')
        // An order « À confirmer » has no customer yet (ADR-075).
        .leftJoin('app.customers as c', (join) =>
          join
            .onRef('c.organization_id', '=', 'o.organization_id')
            .onRef('c.id', '=', 'o.customer_id'),
        )
        .leftJoin('app.staff as t', (join) =>
          join
            .onRef('t.organization_id', '=', 'o.organization_id')
            .onRef('t.id', '=', 'o.staff_id'),
        )
        .leftJoin('app.quotes as q', (join) =>
          join
            .onRef('q.organization_id', '=', 'o.organization_id')
            .onRef('q.id', '=', 'o.quote_id'),
        )
        .leftJoin('app.order_repairs as r', (join) =>
          join
            .onRef('r.organization_id', '=', 'o.organization_id')
            .onRef('r.order_id', '=', 'o.id'),
        )
        .selectAll('o')
        .select([
          'r.device as repair_device',
          'r.imei as repair_imei',
          'r.problem as repair_problem',
          'r.accessories as repair_accessories',
          'r.backup as repair_backup',
          'r.technician as repair_technician',
          'r.step as repair_step',
          'r.under_warranty as repair_warranty',
          'r.accepted_total as repair_accepted_total',
          'r.accepted_at as repair_accepted_at',
          'r.accepted_by as repair_accepted_by',
          sql<string>`o.due_on::text`.as('due_day'),
          sql<string | null>`o.fitting_on::text`.as('fitting_day'),
          'c.name as customer_name',
          'c.phone as customer_phone',
          't.name as staff_name',
          'q.number as quote_number',
          'q.subject as quote_subject',
        ])
        .where('o.organization_id', '=', organizationId)
    );
  }

  private async payments(
    executor: Executor,
    organizationId: string,
    orderIds: string[],
  ): Promise<Map<string, Selectable<OrderPaymentsTable>[]>> {
    const byOrder = new Map<string, Selectable<OrderPaymentsTable>[]>();
    if (orderIds.length === 0) return byOrder;
    const rows = await executor
      .selectFrom('app.order_payments')
      .selectAll()
      .where('organization_id', '=', organizationId)
      .where('order_id', 'in', orderIds)
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    for (const row of rows)
      byOrder.set(row.order_id, [...(byOrder.get(row.order_id) ?? []), row]);
    return byOrder;
  }

  private toDto(
    row: OrderRow,
    payments: Selectable<OrderPaymentsTable>[],
    day: string,
    meal: MealDto | null = null,
  ): OrderDto {
    const paymentDtos = payments.map((p) => ({
      id: p.id,
      kind: p.kind,
      method: p.method,
      provider: p.provider,
      reference: p.reference,
      amount: toNumber(p.amount),
      createdAt: p.created_at.toISOString(),
    }));
    const itemsTotal = toNumber(row.items_total);
    const deliveryFee = toNumber(row.delivery_fee);
    const totals = orderTotals({
      itemsTotal,
      deliveryFee,
      payments: paymentDtos,
    });
    return {
      id: row.id,
      number: row.number,
      status: row.status,
      source: row.source,
      customer: row.customer_id
        ? {
            id: row.customer_id,
            name: row.customer_name ?? '',
            phone: row.customer_phone ?? '',
          }
        : null,
      requester:
        row.source === 'storefront'
          ? { name: row.requester_name, phone: row.requester_phone }
          : null,
      lines: row.lines,
      itemsTotal,
      deliveryFee,
      ...totals,
      dueOn: row.due_day,
      dueTime: row.due_time?.slice(0, 5) ?? null,
      late: isOpenOrder(row.status) && row.due_day < day,
      fulfilment: row.fulfilment,
      deliveryAddress: row.delivery_address,
      deliveryLandmark: row.delivery_landmark,
      deliveryPhone: row.delivery_phone,
      note: row.note,
      step: workshopStepOf(row.status, row.workshop_step),
      fitting: row.fitting_day
        ? {
            on: row.fitting_day,
            time: row.fitting_time?.slice(0, 5) ?? null,
          }
        : null,
      measurementId: row.measurement_id,
      salonStep: salonStepOf({
        status: row.status,
        arrivedAt: row.arrived_at,
      }),
      durationMinutes: row.duration_minutes,
      worksiteStep: worksiteStepOf(row.status),
      meal,
      repair: row.repair_device
        ? {
            device: row.repair_device,
            imei: row.repair_imei,
            problem: row.repair_problem ?? '',
            accessories: row.repair_accessories ?? [],
            backup: row.repair_backup,
            technician: row.repair_technician ?? '',
            step: repairStepOf(row.status, row.repair_step),
            underWarranty: row.repair_warranty ?? false,
            // A yes is to one price: another total asks again (ADR-091).
            accepted:
              row.repair_accepted_at &&
              row.repair_accepted_by &&
              isPriced(row) &&
              toNumber(row.repair_accepted_total) === totals.total
                ? {
                    at: row.repair_accepted_at.toISOString(),
                    by: row.repair_accepted_by,
                  }
                : null,
          }
        : null,
      quote:
        row.quote_id && row.quote_number
          ? {
              id: row.quote_id,
              number: row.quote_number,
              subject: row.quote_subject ?? '',
            }
          : null,
      staff: row.staff_id
        ? { id: row.staff_id, name: row.staff_name ?? '' }
        : null,
      payments: paymentDtos,
      saleId: row.sale_id,
      deliveredAt: row.delivered_at?.toISOString() ?? null,
      cancellation:
        row.cancelled_at && row.cancellation_reason
          ? {
              at: row.cancelled_at.toISOString(),
              reason: row.cancellation_reason,
            }
          : null,
      createdAt: row.created_at.toISOString(),
    };
  }

  private async find(
    executor: Executor,
    organizationId: string,
    id: string,
  ): Promise<OrderDto> {
    if (!UUID_RE.test(id)) throw orderNotFound();
    const row = await this.baseQuery(executor, organizationId)
      .where('o.id', '=', id)
      .executeTakeFirst();
    if (!row) throw orderNotFound();
    const [shop, payments, meals] = await Promise.all([
      this.shop(executor, organizationId),
      this.payments(executor, organizationId, [id]),
      this.meals.ofOrders(executor, organizationId, [row]),
    ]);
    return this.toDto(
      row,
      payments.get(id) ?? [],
      today(shop.timezone),
      meals.get(id),
    );
  }

  /** The order, locked for a change in this transaction. */
  private async lock(trx: Executor, organizationId: string, id: string) {
    if (!UUID_RE.test(id)) throw orderNotFound();
    const row = await trx
      .selectFrom('app.orders')
      .select([
        'id',
        'status',
        'fulfilment',
        'number',
        'workshop_step',
        'lines',
        'arrived_at',
        'staff_id',
        'service',
      ])
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw orderNotFound();
    return row;
  }

  async get(organizationId: string, id: string): Promise<OrderDto> {
    const db = this.database.db;
    const order = await this.find(db, organizationId, id);
    const [history, photos, deliveries, link] = await Promise.all([
      this.history(db, organizationId, id),
      this.photos(db, organizationId, id),
      this.worksites.ofOrder(db, organizationId, id, order.lines),
      db
        .selectFrom('app.orders')
        .select(['client_operation_id', 'source', 'tracking_token_hash'])
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .executeTakeFirstOrThrow(),
    ]);
    return {
      ...order,
      history,
      photos,
      deliveries,
      trackingToken:
        link.source === 'counter' && link.tracking_token_hash
          ? trackingToken(link.client_operation_id, id)
          : null,
    };
  }

  private async photos(
    executor: Executor,
    organizationId: string,
    id: string,
  ): Promise<OrderPhotoDto[]> {
    const rows = await executor
      .selectFrom('app.order_photos')
      .select(['id', 'created_at'])
      .where('organization_id', '=', organizationId)
      .where('order_id', '=', id)
      .where('removed_at', 'is', null)
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    return rows.map((row) => ({
      id: row.id,
      addedAt: row.created_at.toISOString(),
    }));
  }

  /** The steps of the workshop, oldest first (ADR-087). */
  private async history(
    executor: Executor,
    organizationId: string,
    id: string,
  ): Promise<OrderEventDto[]> {
    const rows = await executor
      .selectFrom('app.order_events as e')
      .innerJoin('app.user_profiles as u', 'u.id', 'e.created_by')
      .select(['e.step', 'e.created_at', 'u.display_name', 'u.contact'])
      .where('e.organization_id', '=', organizationId)
      .where('e.order_id', '=', id)
      .orderBy('e.created_at')
      .orderBy('e.id')
      .execute();
    return rows.map((row) => ({
      step: row.step,
      at: row.created_at.toISOString(),
      by: row.display_name?.trim() || row.contact,
    }));
  }

  async list(
    organizationId: string,
    query: OrderListQuery,
  ): Promise<OrderDto[]> {
    const db = this.database.db;
    let q = this.baseQuery(db, organizationId);
    if (query.customerId) {
      if (!UUID_RE.test(query.customerId)) return [];
      q = q.where('o.customer_id', '=', query.customerId);
    }
    if (query.from)
      q = q.where('o.due_on', '>=', sql<Date>`${query.from}::date`);
    if (query.to) q = q.where('o.due_on', '<=', sql<Date>`${query.to}::date`);
    q =
      query.state === 'all'
        ? q
            .where('o.status', '<>', 'cancelled')
            .orderBy('o.due_on')
            .orderBy(sql`o.due_time nulls first`)
            .orderBy('o.created_at')
            .limit(ALL_SHOWN)
        : query.state === 'open'
          ? q
              .where('o.status', 'not in', ['delivered', 'cancelled'])
              .orderBy('o.due_on')
              .orderBy(sql`o.due_time nulls last`)
              .orderBy('o.created_at')
          : q
              .where('o.status', 'in', ['delivered', 'cancelled'])
              .orderBy('o.updated_at', 'desc')
              .limit(CLOSED_SHOWN);
    const [rows, shop] = await Promise.all([
      q.execute(),
      this.shop(db, organizationId),
    ]);
    const payments = await this.payments(
      db,
      organizationId,
      rows.map((r) => r.id),
    );
    const meals = await this.meals.ofOrders(db, organizationId, rows);
    const day = today(shop.timezone);
    return rows.map((row) =>
      this.toDto(row, payments.get(row.id) ?? [], day, meals.get(row.id)),
    );
  }

  async summary(organizationId: string): Promise<OrdersSummaryDto> {
    const db = this.database.db;
    const shop = await this.shop(db, organizationId);
    const day = today(shop.timezone);
    const { rows } = await sql<{
      to_confirm: string;
      due_now: string;
      late: string;
      waiting: string;
      open: string;
      fittings: string;
    }>`
      select count(*) filter (where status = 'to_confirm') as to_confirm,
             count(*) filter (where status <> 'to_confirm' and due_on <= ${day}::date) as due_now,
             count(*) filter (where status <> 'to_confirm' and due_on < ${day}::date) as late,
             count(*) filter (
               where status = 'ready'
                 and updated_at < now() - make_interval(days => ${shop.order_ready_reminder_days})
             ) as waiting,
             count(*) filter (where status <> 'to_confirm') as open,
             count(*) filter (
               where status in ('received', 'in_preparation')
                 and fitting_on <= ${day}::date
             ) as fittings
        from app.orders
       where organization_id = ${organizationId}
         and status not in ('delivered', 'cancelled')`.execute(db);
    const row = rows[0]!;
    return {
      toConfirm: toNumber(row.to_confirm),
      dueNow: toNumber(row.due_now),
      late: toNumber(row.late),
      waitingReady: toNumber(row.waiting),
      open: toNumber(row.open),
      fittingsNow: toNumber(row.fittings),
    };
  }

  /** The lines as they are kept: names and prices of the day. */
  private async buildLines(
    trx: Executor,
    organizationId: string,
    given: OrderLineInput[],
  ): Promise<StoredOrderLine[]> {
    const ids = [
      ...new Set(given.flatMap((l) => (l.productId ? [l.productId] : []))),
    ];
    const products = new Map(
      (ids.length === 0
        ? []
        : await trx
            .selectFrom('app.products')
            .select([
              'id',
              'name',
              'unit',
              'sale_price',
              'status',
              'system_role',
              'open_price',
              'kind',
            ])
            .where('organization_id', '=', organizationId)
            .where('id', 'in', ids)
            .execute()
      ).map((p) => [p.id, p]),
    );
    // A fabric of the workshop: one of its own products (ADR-088).
    const fabricIds = [
      ...new Set(
        given.flatMap((l) => (l.fabric?.productId ? [l.fabric.productId] : [])),
      ),
    ];
    const fabrics = new Map(
      (fabricIds.length === 0
        ? []
        : await trx
            .selectFrom('app.products')
            .select(['id', 'name'])
            .where('organization_id', '=', organizationId)
            .where('id', 'in', fabricIds)
            .where('status', '=', 'active')
            .where('kind', '=', 'product')
            .where('system_role', 'is', null)
            .execute()
      ).map((p) => [p.id, p]),
    );
    const fabricOf = (index: number) => {
      const { fabric } = given[index]!;
      if (!fabric) return {};
      if (!fabric.productId) return { fabric };
      const product = fabrics.get(fabric.productId);
      if (!product)
        throw invalid(
          `lines.${index}.fabric.productId`,
          'Tissu inconnu ou archivé.',
        );
      return { fabric: { ...fabric, name: fabric.name || product.name } };
    };
    const free = await trx
      .selectFrom('app.products')
      .select(['unit'])
      .where('organization_id', '=', organizationId)
      .where('system_role', '=', 'open_sale')
      .executeTakeFirst();
    if (!free)
      throw new Error(`Shop ${organizationId} has no « Vente au montant »`);

    return given.map((line, index) => {
      if (!line.productId)
        return {
          productId: null,
          label: line.label,
          unit: free.unit,
          quantity: line.quantity,
          unitPrice: Math.round(line.agreedTotal! / line.quantity),
          lineTotal: line.agreedTotal!,
          note: line.note,
          ...fabricOf(index),
          ...(line.shade ? { shade: line.shade } : {}),
          // Named by hand: work, not goods of the catalogue.
          service: true,
        };
      const product = products.get(line.productId);
      if (!product || product.status !== 'active' || product.system_role)
        throw invalid(
          `lines.${index}.productId`,
          'Produit inconnu ou archivé.',
        );
      if (product.open_price && line.agreedTotal === null)
        throw invalid(
          `lines.${index}.agreedTotal`,
          `Tapez le prix de « ${product.name} ».`,
        );
      const unitPrice = toNumber(product.sale_price);
      return {
        productId: product.id,
        label: product.name,
        unit: product.unit,
        quantity: line.quantity,
        unitPrice,
        lineTotal: orderLineTotal(unitPrice, line.quantity, line.agreedTotal),
        note: line.note,
        ...fabricOf(index),
        ...(line.shade ? { shade: line.shade } : {}),
        service: product.kind === 'service',
      };
    });
  }

  async create(
    tenant: TenantContext,
    user: AuthContext,
    input: CreateOrderInput,
    requestId: string | null,
  ): Promise<{ order: OrderDto; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    const id = await this.database.db.transaction().execute(async (trx) => {
      const previous = await trx
        .selectFrom('app.orders')
        .select('id')
        .where('organization_id', '=', organizationId)
        .where('client_operation_id', '=', input.clientOperationId)
        .executeTakeFirst();
      if (previous) return { id: previous.id, replayed: true };

      const shop = await this.shop(trx, organizationId);
      // An option the merchant turns on (ADR-072): checked here, not only
      // hidden in the interface.
      if (!shop.orders_enabled && !alwaysTakesOrders(shop.trade))
        throw new ApiException(
          HttpStatus.FORBIDDEN,
          'ORDERS_DISABLED',
          'Les commandes ne sont pas activées pour cette boutique (Paramètres › Mon application).',
        );
      const customer = await trx
        .selectFrom('app.customers')
        .select(['id', 'status'])
        .where('organization_id', '=', organizationId)
        .where('id', '=', input.customerId)
        .executeTakeFirst();
      if (!customer || customer.status !== 'active')
        throw invalid('customerId', 'Client inconnu.');
      if (input.measurementId) {
        const measured = await trx
          .selectFrom('app.customer_measurements')
          .select('id')
          .where('organization_id', '=', organizationId)
          .where('customer_id', '=', input.customerId)
          .where('id', '=', input.measurementId)
          .executeTakeFirst();
        if (!measured)
          throw invalid(
            'measurementId',
            'Ces mesures ne sont pas celles de ce client.',
          );
      }

      if (input.staffId) {
        await this.freeStaff(trx, organizationId, {
          staffId: input.staffId,
          dueOn: input.dueOn,
          dueTime: input.dueTime,
          minutes: input.durationMinutes,
        });
      }
      const lines = await this.buildLines(trx, organizationId, input.lines);
      // A repair left before its diagnosis: its price comes later.
      if (input.repair && lines.length === 0)
        lines.push({
          productId: null,
          label: REPAIR_TO_PRICE,
          unit: 'prestation',
          quantity: 1,
          unitPrice: 0,
          lineTotal: 0,
          note: '',
          priceToSet: true,
          service: true,
        });
      const itemsTotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
      const total = itemsTotal + input.deliveryFee;
      if (input.deposit && input.deposit.amount > total)
        throw invalid(
          'deposit.amount',
          total === 0
            ? 'Donnez d’abord le prix, puis recevez l’avance.'
            : `L’avance ne peut pas dépasser le total (${formatAmount(total, shop.default_currency)}).`,
        );

      const day = today(shop.timezone);
      const next = await takeSequenceNumber(
        trx,
        organizationId,
        'order',
        Number(day.slice(0, 4)),
      );
      const number = `C-${day.slice(0, 4)}-${String(next).padStart(4, '0')}`;
      // The id first: the customer's link is derived from it.
      const id = randomUUID();
      await trx
        .insertInto('app.orders')
        .values({
          id,
          // An outfit or a repair has a page to follow (ADR-088, ADR-091).
          tracking_token_hash:
            shop.trade === 'couture' || input.repair
              ? sha256(trackingToken(input.clientOperationId, id))
              : null,
          organization_id: organizationId,
          number,
          customer_id: input.customerId,
          lines: JSON.stringify(lines),
          items_total: itemsTotal,
          due_on: input.dueOn,
          due_time: input.dueTime,
          fulfilment: input.fulfilment,
          delivery_address: input.deliveryAddress,
          delivery_landmark: input.deliveryLandmark,
          delivery_phone: input.deliveryPhone,
          delivery_fee: input.deliveryFee,
          note: input.note,
          fitting_on: input.fitting?.on ?? null,
          fitting_time: input.fitting?.time ?? null,
          measurement_id: input.measurementId,
          duration_minutes: input.durationMinutes,
          staff_id: input.staffId,
          client_operation_id: input.clientOperationId,
          created_by: user.userId,
        })
        .execute();
      if (input.repair)
        await trx
          .insertInto('app.order_repairs')
          .values({
            organization_id: organizationId,
            order_id: id,
            device: input.repair.device,
            imei: input.repair.imei,
            problem: input.repair.problem,
            accessories: JSON.stringify(input.repair.accessories),
            backup: input.repair.backup,
            technician: input.repair.technician,
          })
          .execute();
      if (input.deposit)
        await trx
          .insertInto('app.order_payments')
          .values({
            organization_id: organizationId,
            order_id: id,
            kind: 'deposit',
            method: input.deposit.method,
            provider: input.deposit.provider,
            reference: input.deposit.reference,
            amount: input.deposit.amount,
            client_operation_id: randomUUID(),
            created_by: user.userId,
          })
          .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.created',
        targetType: 'order',
        targetId: id,
        metadata: {
          number,
          total,
          ...(input.deposit ? { deposit: input.deposit.amount } : {}),
        },
        requestId,
      });
      return { id, replayed: false };
    });
    return {
      order: await this.get(organizationId, id.id),
      replayed: id.replayed,
    };
  }

  async receiveDeposit(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: OrderDepositInput,
    requestId: string | null,
  ): Promise<{ order: OrderDto; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    const replayed = await this.database.db
      .transaction()
      .execute(async (trx) => {
        const order = await this.lock(trx, organizationId, id);
        const previous = await trx
          .selectFrom('app.order_payments')
          .select('order_id')
          .where('organization_id', '=', organizationId)
          .where('client_operation_id', '=', input.clientOperationId)
          .executeTakeFirst();
        if (previous) {
          if (previous.order_id !== id)
            throw conflict('OPERATION_REUSED', 'Opération déjà utilisée.');
          return true;
        }
        if (order.status === 'to_confirm') throw toConfirm();
        if (!isOpenOrder(order.status)) throw closed();
        const current = await this.find(trx, organizationId, id);
        const shop = await this.shop(trx, organizationId);
        if (input.amount > current.remaining)
          throw invalid(
            'amount',
            current.remaining === 0
              ? 'Cette commande est déjà toute payée.'
              : `Il reste ${formatAmount(current.remaining, shop.default_currency)} à payer : l’avance ne peut pas dépasser.`,
          );
        await trx
          .insertInto('app.order_payments')
          .values({
            organization_id: organizationId,
            order_id: id,
            kind: 'deposit',
            method: input.method,
            provider: input.provider,
            reference: input.reference,
            amount: input.amount,
            client_operation_id: input.clientOperationId,
            created_by: user.userId,
          })
          .execute();
        await this.audit.record(trx, {
          organizationId,
          actorType: 'user',
          actorId: user.userId,
          action: 'order.deposit_received',
          targetType: 'order',
          targetId: id,
          metadata: {
            number: order.number,
            amount: input.amount,
            method: input.method,
          },
          requestId,
        });
        return false;
      });
    return { order: await this.get(organizationId, id), replayed };
  }

  async setStatus(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: OrderStatusInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      if (order.status === 'to_confirm') throw toConfirm();
      if (!isOpenOrder(order.status)) throw closed();
      if (
        input.status === 'out_for_delivery' &&
        order.fulfilment !== 'delivery'
      )
        throw invalid(
          'status',
          'Une commande à retirer ne part pas en livraison.',
        );
      if (input.status === order.status) return;
      // The kitchen says when a meal is ready (ADR-092).
      if (order.service && input.status !== 'out_for_delivery')
        throw byTheKitchen();
      await trx
        .updateTable('app.orders')
        // The common steps know nothing of the workshop's (ADR-087).
        .set({ status: input.status, workshop_step: null })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.status_changed',
        targetType: 'order',
        targetId: id,
        metadata: {
          number: order.number,
          from: order.status,
          to: input.status,
        },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }

  /**
   * The fabric of the workshop leaves its stock when it is cut, once; it
   * comes back when the order returns to the measurements (ADR-088). A cut
   * fabric does not come back from a cancelled order: the shop corrects
   * the stock when it is still usable.
   */
  private async moveFabric(
    trx: Executor,
    organizationId: string,
    user: AuthContext,
    order: { id: string; number: string; lines: StoredOrderLine[] },
    { out }: { out: boolean },
  ): Promise<void> {
    const moving = order.lines.filter(
      ({ fabric }) =>
        fabric?.productId && fabric.meters && Boolean(fabric.taken) !== out,
    );
    if (moving.length === 0) return;
    await this.stock.move(
      trx,
      organizationId,
      user.userId,
      moving.map(({ fabric }) => ({
        productId: fabric!.productId!,
        quantity: out ? -fabric!.meters! : fabric!.meters!,
      })),
      out
        ? `Tissu coupé, commande ${order.number}`
        : `Tissu rendu, commande ${order.number}`,
    );
    await trx
      .updateTable('app.orders')
      .set({
        lines: JSON.stringify(
          order.lines.map((line) =>
            moving.includes(line)
              ? { ...line, fabric: { ...line.fabric, taken: out } }
              : line,
          ),
        ),
      })
      .where('organization_id', '=', organizationId)
      .where('id', '=', order.id)
      .execute();
  }

  /** « Marquer Coupe, Couture, Prêt »: the steps of the workshop (ADR-087). */
  async setStep(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: WorkshopStepInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      if (order.status === 'to_confirm') throw toConfirm();
      if (!isOpenOrder(order.status)) throw closed();
      const from = workshopStepOf(order.status, order.workshop_step);
      // Touched twice: the same answer, one line in the history.
      if (from === input.step) return;
      await this.moveFabric(trx, organizationId, user, order, {
        out: input.step !== 'measures',
      });
      await trx
        .updateTable('app.orders')
        .set(
          input.step === 'measures'
            ? { status: 'received', workshop_step: null }
            : input.step === 'ready'
              ? { status: 'ready', workshop_step: null }
              : { status: 'in_preparation', workshop_step: input.step },
        )
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await trx
        .insertInto('app.order_events')
        .values({
          organization_id: organizationId,
          order_id: id,
          step: input.step,
          created_by: user.userId,
        })
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.status_changed',
        targetType: 'order',
        targetId: id,
        metadata: { number: order.number, from, to: input.step },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }

  /**
   * Someone of the salon, active and free at that hour (ADR-089). Locked:
   * two phones do not give the same hour twice.
   */
  private async freeStaff(
    trx: Executor,
    organizationId: string,
    wanted: {
      staffId: string;
      dueOn: string;
      dueTime: string | null;
      minutes: number | null;
      /** The appointment being moved does not bother itself. */
      except?: string;
    },
  ): Promise<void> {
    const staff = await trx
      .selectFrom('app.staff')
      .select(['id', 'name', 'status'])
      .where('organization_id', '=', organizationId)
      .where('id', '=', wanted.staffId)
      .forUpdate()
      .executeTakeFirst();
    if (!staff || staff.status !== 'active')
      throw invalid('staffId', 'Cette personne n’est plus dans l’équipe.');
    if (!wanted.dueTime) return;
    const slot = {
      start: minutesOf(wanted.dueTime),
      minutes: wanted.minutes ?? DEFAULT_DURATION,
    };
    const others = await trx
      .selectFrom('app.orders as o')
      .leftJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 'o.organization_id')
          .onRef('c.id', '=', 'o.customer_id'),
      )
      .select(['o.id', 'o.due_time', 'o.duration_minutes', 'c.name'])
      .where('o.organization_id', '=', organizationId)
      .where('o.staff_id', '=', wanted.staffId)
      .where('o.due_on', '=', sql<Date>`${wanted.dueOn}::date`)
      .where('o.due_time', 'is not', null)
      .where('o.status', 'in', ['received', 'in_preparation', 'ready'])
      .execute();
    for (const other of others) {
      if (other.id === wanted.except) continue;
      const taken = {
        start: minutesOf(other.due_time!.slice(0, 5)),
        minutes: other.duration_minutes ?? DEFAULT_DURATION,
      };
      if (overlaps(slot, taken))
        throw conflict(
          'SLOT_TAKEN',
          `${staff.name} est prise de ${hoursText(timeOf(taken.start))} à ${hoursText(timeOf(taken.start + taken.minutes))}${other.name ? ` (${other.name})` : ''}. Choisissez une autre heure.`,
        );
    }
  }

  /** An appointment moved: day, hour, length, who serves (ADR-089). */
  async moveAppointment(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: AppointmentInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      if (order.status === 'to_confirm') throw toConfirm();
      if (!isOpenOrder(order.status)) throw closed();
      if (input.staffId)
        await this.freeStaff(trx, organizationId, {
          staffId: input.staffId,
          dueOn: input.dueOn,
          dueTime: input.dueTime,
          minutes: input.durationMinutes,
          except: id,
        });
      await trx
        .updateTable('app.orders')
        .set({
          due_on: input.dueOn,
          due_time: input.dueTime,
          duration_minutes: input.durationMinutes,
          staff_id: input.staffId,
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.rescheduled',
        targetType: 'order',
        targetId: id,
        metadata: {
          number: order.number,
          dueOn: input.dueOn,
          dueTime: input.dueTime,
        },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }

  /** « Elle est arrivée », « Commencer » (ADR-089). */
  async setSalonStep(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: SalonStepInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      if (order.status === 'to_confirm') throw toConfirm();
      if (!isOpenOrder(order.status)) throw closed();
      const from = salonStepOf({
        status: order.status,
        arrivedAt: order.arrived_at,
      });
      if (from === input.step) return;
      await trx
        .updateTable('app.orders')
        .set({
          status: input.step === 'serving' ? 'in_preparation' : 'received',
          arrived_at:
            input.step === 'planned' ? null : (order.arrived_at ?? new Date()),
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.status_changed',
        targetType: 'order',
        targetId: id,
        metadata: { number: order.number, from, to: input.step },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }

  /** What is done or sold, changed before it is paid (ADR-089). */
  async setLines(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: OrderLinesInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      if (order.status === 'to_confirm') throw toConfirm();
      if (!isOpenOrder(order.status)) throw closed();
      if (order.lines.some((line) => line.fabric?.taken))
        throw conflict(
          'FABRIC_CUT',
          'Le tissu est déjà coupé : revenez à « Mesures » pour changer la tenue.',
        );
      if (order.service) throw byTheKitchen();
      await this.worksites.beforeNewLines(trx, organizationId, id);
      const current = await this.find(trx, organizationId, id);
      const built = await this.buildLines(trx, organizationId, input.lines);
      // Under the guarantee, what is added is free too (ADR-091).
      const lines = current.repair?.underWarranty
        ? built.map((line) => ({
            ...line,
            unitPrice: Math.round(line.lineTotal / line.quantity),
            lineTotal: 0,
          }))
        : built;
      const itemsTotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
      if (itemsTotal + current.deliveryFee < current.paid) {
        const shop = await this.shop(trx, organizationId);
        throw invalid(
          'lines',
          `${formatAmount(current.paid, shop.default_currency)} sont déjà payés : le total ne peut pas être plus bas.`,
        );
      }
      await trx
        .updateTable('app.orders')
        .set({ lines: JSON.stringify(lines), items_total: itemsTotal })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.lines_changed',
        targetType: 'order',
        targetId: id,
        metadata: {
          number: order.number,
          from: current.itemsTotal,
          to: itemsTotal,
        },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }

  /** The day the outfit is tried on, moved or removed (ADR-087). */
  async setFitting(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: SetFittingInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      if (order.status === 'to_confirm') throw toConfirm();
      if (!isOpenOrder(order.status)) throw closed();
      await trx
        .updateTable('app.orders')
        .set({
          fitting_on: input.fitting?.on ?? null,
          fitting_time: input.fitting?.time ?? null,
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.fitting_set',
        targetType: 'order',
        targetId: id,
        metadata: { number: order.number, on: input.fitting?.on ?? null },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }

  /**
   * The handover: an ordinary sale (ticket, stock, statistics, accounts)
   * whose first payments are the deposits, already in the money.
   */
  async deliver(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: DeliverOrderInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    if (!roleHasPermission(tenant.role, 'sales.create'))
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'PERMISSION_DENIED',
        'Seuls ceux qui vendent remettent une commande.',
      );
    const order = await this.get(organizationId, id);
    if (order.status === 'to_confirm') throw toConfirm();
    if (!isOpenOrder(order.status)) {
      // A handover sent twice answers with the order handed over.
      if (order.status === 'delivered') return order;
      throw closed();
    }
    if (!isPriced(order))
      throw conflict(
        'PRICE_MISSING',
        'Donnez d’abord le prix de la réparation.',
      );
    const db = this.database.db;
    const system = async (role: 'open_sale' | 'delivery_fee') => {
      const found = await db
        .selectFrom('app.products')
        .select('id')
        .where('organization_id', '=', organizationId)
        .where('system_role', '=', role)
        .executeTakeFirst();
      if (found) return found.id;
      // The delivery fee is sold as a line of its own (ADR-072).
      const shop = await this.shop(db, organizationId);
      await db
        .insertInto('app.products')
        .values({
          organization_id: organizationId,
          name: 'Frais de livraison',
          unit: shop.offer === 'services' ? 'prestation' : 'piece',
          kind: 'service',
          sale_price: 0,
          track_stock: false,
          open_price: true,
          system_role: role,
          status: 'active',
          client_operation_id: randomUUID(),
          created_by: user.userId,
        })
        .onConflict((oc) =>
          oc
            .columns(['organization_id', 'system_role'])
            .where('system_role', 'is not', null)
            .doNothing(),
        )
        .execute();
      return (
        await db
          .selectFrom('app.products')
          .select('id')
          .where('organization_id', '=', organizationId)
          .where('system_role', '=', role)
          .executeTakeFirstOrThrow()
      ).id;
    };
    const freeId = order.lines.some((l) => !l.productId)
      ? await system('open_sale')
      : null;
    const feeId = order.deliveryFee > 0 ? await system('delivery_fee') : null;

    // Deposits, by way of paying: a sale takes five payments at most.
    const deposits = new Map<string, PaymentInput>();
    for (const p of order.payments) {
      const key = `${p.method}|${p.provider ?? ''}`;
      const sign = p.kind === 'deposit' ? 1 : -1;
      const known = deposits.get(key);
      deposits.set(key, {
        method: p.method,
        provider: p.provider,
        reference: known ? null : p.reference,
        amount: (known?.amount ?? 0) + sign * p.amount,
      });
    }
    const paidBefore = [...deposits.values()].filter((p) => p.amount > 0);
    const payments = [...paidBefore, ...input.payments];
    if (payments.length > 5)
      throw invalid('payments', '5 paiements au plus, avances comprises.');

    const sale: CreateSaleInput = {
      // The order's own id: a handover sent twice records one sale.
      clientOperationId: order.id,
      // Only a meal may have no customer (ADR-092).
      customerId: order.customer?.id ?? null,
      lines: [
        ...order.lines.map((line) => {
          // « Vente au montant » counts in whole numbers: 1,5 m³ of sand
          // written by hand is one line, with its measure in words.
          const inWords = !line.productId && UNITS[line.unit].decimals;
          return {
            productId: line.productId ?? freeId!,
            productUnitId: null,
            conversion: null,
            quantity: inWords ? 1 : line.quantity,
            agreedTotal: line.lineTotal,
            label: line.productId
              ? null
              : inWords
                ? `${line.label.slice(0, 80)}, ${formatQuantity(line.quantity, line.unit)}`
                : line.label,
          };
        }),
        ...(feeId
          ? [
              {
                productId: feeId,
                productUnitId: null,
                conversion: null,
                quantity: 1,
                agreedTotal: order.deliveryFee,
                label: null,
              },
            ]
          : []),
      ],
      discount: 0,
      payments,
      cashReceived: input.cashReceived,
      expectedTotal: order.total,
    };
    await this.sales.create(tenant, user, sale, requestId, undefined, {
      deposits: paidBefore.length,
      free: order.repair?.underWarranty,
      onStart: (trx) =>
        this.worksites.beforeSale(trx, organizationId, user, id),
      onRecorded: async (trx, saleId) => {
        const locked = await this.lock(trx, organizationId, id);
        if (!isOpenOrder(locked.status)) throw closed();
        // Handed over without a stop at the cutting table.
        await this.moveFabric(trx, organizationId, user, locked, { out: true });
        // The share of who served, at today's rate (ADR-089).
        const staff = locked.staff_id
          ? await trx
              .selectFrom('app.staff')
              .select('commission_basis_points')
              .where('organization_id', '=', organizationId)
              .where('id', '=', locked.staff_id)
              .executeTakeFirst()
          : undefined;
        const services = locked.lines
          .filter((line) => line.service)
          .reduce((sum, line) => sum + line.lineTotal, 0);
        await trx
          .updateTable('app.orders')
          .set({
            status: 'delivered',
            sale_id: saleId,
            delivered_at: new Date(),
            ...(staff && {
              commission_basis_points: staff.commission_basis_points,
              commission_amount: commissionOf(
                services,
                staff.commission_basis_points,
              ),
            }),
          })
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .execute();
        if (locked.service)
          await this.meals.close(trx, organizationId, id, 'paid');
        await this.audit.record(trx, {
          organizationId,
          actorType: 'user',
          actorId: user.userId,
          action: 'order.delivered',
          targetType: 'order',
          targetId: id,
          metadata: { number: order.number, saleId, total: order.total },
          requestId,
        });
      },
    });
    return this.get(organizationId, id);
  }

  /** Cancelled before the handover: the deposit always goes back. */
  async cancel(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: CancelOrderInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      if (order.status === 'to_confirm') throw toConfirm();
      if (!isOpenOrder(order.status)) throw closed();
      await this.worksites.beforeCancel(trx, organizationId, id);
      const current = await this.find(trx, organizationId, id);
      if (current.paid > 0) {
        if (!input.refund)
          throw invalid(
            'refund',
            'Dites comment l’avance est rendue au client.',
          );
        await trx
          .insertInto('app.order_payments')
          .values({
            organization_id: organizationId,
            order_id: id,
            kind: 'refund',
            method: input.refund.method,
            provider: input.refund.provider,
            reference: input.refund.reference,
            amount: current.paid,
            client_operation_id: randomUUID(),
            created_by: user.userId,
          })
          .execute();
      }
      await trx
        .updateTable('app.orders')
        .set({
          status: 'cancelled',
          cancelled_at: new Date(),
          cancelled_by: user.userId,
          cancellation_reason: input.reason,
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      if (order.service)
        await this.meals.close(trx, organizationId, id, 'cancelled');
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.cancelled',
        targetType: 'order',
        targetId: id,
        metadata: {
          number: order.number,
          reason: input.reason,
          ...(current.paid > 0 ? { refunded: current.paid } : {}),
        },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }

  // -------------------------------------------------------------------------
  // Orders sent from the storefront (ADR-075)
  // -------------------------------------------------------------------------

  /** The order to confirm, locked; null when it was already accepted. */
  private async lockToConfirm(
    trx: Executor,
    organizationId: string,
    id: string,
  ) {
    if (!UUID_RE.test(id)) throw orderNotFound();
    const row = await trx
      .selectFrom('app.orders')
      .select([
        'id',
        'status',
        'number',
        'source',
        'lines',
        'requester_name',
        'requester_phone',
      ])
      .where('organization_id', '=', organizationId)
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw orderNotFound();
    return row;
  }

  /**
   * « Accepter »: the order becomes « Reçue ». The person is linked to a
   * customer of the shop, or becomes one; the prices « sur demande » are
   * set here. Sent twice, it answers with the accepted order.
   */
  async accept(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: AcceptOrderInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lockToConfirm(trx, organizationId, id);
      if (order.status === 'cancelled') throw closed();
      if (order.status !== 'to_confirm') return;

      let customerId = input.customerId;
      if (customerId) {
        const customer = await trx
          .selectFrom('app.customers')
          .select(['id', 'status'])
          .where('organization_id', '=', organizationId)
          .where('id', '=', customerId)
          .executeTakeFirst();
        if (!customer || customer.status !== 'active')
          throw invalid('customerId', 'Client inconnu.');
      } else {
        // The order's id as the operation: accepting twice creates one
        // customer.
        const { customer } = await this.customers.create(
          trx,
          tenant,
          user,
          {
            name: order.requester_name,
            phone: order.requester_phone,
            notes: '',
            email: '',
            address: '',
            taxId: '',
            creditLimit: null,
            wholesale: false,
            clientOperationId: order.id,
          },
          requestId,
        );
        customerId = customer.id;
      }

      const prices = new Map(input.prices.map((p) => [p.line, p.lineTotal]));
      const lines: StoredOrderLine[] = order.lines.map((line, index) => {
        if (!line.priceToSet) return line;
        const lineTotal = prices.get(index);
        if (lineTotal === undefined)
          throw invalid(
            `prices.${index}`,
            `Tapez le prix de « ${line.label} ».`,
          );
        return {
          ...line,
          lineTotal,
          unitPrice: Math.round(lineTotal / line.quantity),
          priceToSet: false,
        };
      });
      const itemsTotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
      await trx
        .updateTable('app.orders')
        .set({
          status: 'received',
          customer_id: customerId,
          lines: JSON.stringify(lines),
          items_total: itemsTotal,
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      const shop = await this.shop(trx, organizationId);
      await sql`
        insert into app.storefront_daily_stats (organization_id, day, orders_accepted)
        values (${organizationId}, ${today(shop.timezone)}::date, 1)
        on conflict (organization_id, day)
        do update set orders_accepted = app.storefront_daily_stats.orders_accepted + 1`.execute(
        trx,
      );
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.accepted',
        targetType: 'order',
        targetId: id,
        metadata: { number: order.number, total: itemsTotal },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }

  /** « Autre jour »: another day proposed, before accepting. */
  async reschedule(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: RescheduleOrderInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lockToConfirm(trx, organizationId, id);
      if (order.status !== 'to_confirm') throw notToConfirm();
      const shop = await this.shop(trx, organizationId);
      if (!storefrontDueOnAllowed(input.dueOn, today(shop.timezone)))
        throw invalid(
          'dueOn',
          'Choisissez un jour entre aujourd’hui et dans 30 jours.',
        );
      await trx
        .updateTable('app.orders')
        .set({ due_on: input.dueOn, due_time: input.dueTime })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.rescheduled',
        targetType: 'order',
        targetId: id,
        metadata: { number: order.number, dueOn: input.dueOn },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }

  /** « Refuser »: an order to confirm is cancelled, with its reason. */
  async decline(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: DeclineOrderInput,
    requestId: string | null,
  ): Promise<OrderDto> {
    const organizationId = tenant.organizationId;
    const reason = declineReasonText(input);
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lockToConfirm(trx, organizationId, id);
      // Refused twice: the same answer.
      if (order.status === 'cancelled' && order.source === 'storefront') return;
      if (order.status !== 'to_confirm') throw notToConfirm();
      await trx
        .updateTable('app.orders')
        .set({
          status: 'cancelled',
          cancelled_at: new Date(),
          cancelled_by: user.userId,
          cancellation_reason: reason,
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.declined',
        targetType: 'order',
        targetId: id,
        metadata: { number: order.number, reason },
        requestId,
      });
    });
    return this.get(organizationId, id);
  }
}
