import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  deliveryProgress,
  formatAmount,
  isAllDelivered,
  isDeliverable,
  isOpenOrder,
  lineKey,
  quantityProblem,
  roleHasPermission,
  SERVICE_UNITS,
  WORKSITE_DEFAULTS,
  type CompleteDeliveryInput,
  type CreateDeliveryInput,
  type DeliveryBoardDto,
  type DeliveryDetailDto,
  type DeliveryDto,
  type DeliveryOrderDto,
  type DocumentLine,
  type OrderFromQuoteInput,
  type OrderStatus,
  type Unit,
  type UpdateDeliveryInput,
  type WorksiteRecipeInput,
  type WorksiteSettingsDto,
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
  OrderDeliveriesTable,
  StoredOrderLine,
} from '../database/schema.js';
import { takeSequenceNumber } from '../database/sequences.js';
import { StockMovesService } from './stock-moves.service.js';

const deliveryNotFound = () =>
  notFound('DELIVERY_NOT_FOUND', 'Livraison introuvable.');
const orderNotFound = () =>
  notFound('ORDER_NOT_FOUND', 'Commande introuvable.');
const orderClosed = () =>
  conflict(
    'ORDER_CLOSED',
    'Cette commande est déjà remise ou annulée : elle ne change plus.',
  );

/** Deliveries already made, shown under those to come. */
const RECENT_SHOWN = 20;
/** Open orders read to find what is not planned yet. */
const OPEN_SHOWN = 500;

type DeliveryRow = Pick<
  Selectable<OrderDeliveriesTable>,
  | 'id'
  | 'order_id'
  | 'number'
  | 'status'
  | 'lines'
  | 'note'
  | 'receiver_name'
  | 'signature'
  | 'delivered_at'
> & { planned_day: string };

/**
 * Total of a document shared between its lines, so that the order costs
 * what the quote said, discount included, to the last franc.
 */
export function shareTotal(lineTotals: number[], total: number): number[] {
  const subtotal = lineTotals.reduce((sum, value) => sum + value, 0);
  if (subtotal === 0) return lineTotals;
  let given = 0;
  let seen = 0;
  return lineTotals.map((value) => {
    seen += value;
    const upTo = Math.round((seen * total) / subtotal);
    const share = upTo - given;
    given = upTo;
    return share;
  });
}

/** Worksites of a hardware shop (ADR-090). */
@Injectable()
export class WorksitesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly stock: StockMovesService,
  ) {}

  // --- Rates ----------------------------------------------------------------

  async settings(
    organizationId: string,
    executor: Executor = this.database.db,
  ): Promise<WorksiteSettingsDto> {
    const row = await executor
      .selectFrom('app.worksite_settings')
      .select('recipes')
      .where('organization_id', '=', organizationId)
      .executeTakeFirst();
    return row ? { recipes: row.recipes } : WORKSITE_DEFAULTS;
  }

  async updateRecipe(
    tenant: TenantContext,
    user: AuthContext,
    { kind, recipe }: WorksiteRecipeInput,
    requestId: string | null,
  ): Promise<WorksiteSettingsDto> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const ids = [
        ...new Set(recipe.materials.flatMap((m) => m.productId ?? [])),
      ];
      const known = new Set(
        ids.length === 0
          ? []
          : (
              await trx
                .selectFrom('app.products')
                .select('id')
                .where('organization_id', '=', organizationId)
                .where('id', 'in', ids)
                .execute()
            ).map((product) => product.id),
      );
      recipe.materials.forEach((material, index) => {
        if (material.productId && !known.has(material.productId))
          throw invalid(
            `recipe.materials.${index}.productId`,
            'Produit inconnu.',
          );
      });
      // Two people setting two recipes at once: both are kept.
      await trx
        .insertInto('app.worksite_settings')
        .values({
          organization_id: organizationId,
          recipes: JSON.stringify(WORKSITE_DEFAULTS.recipes),
          updated_by: user.userId,
        })
        .onConflict((oc) => oc.column('organization_id').doNothing())
        .execute();
      await trx
        .updateTable('app.worksite_settings')
        .set({
          recipes: sql<string>`recipes || ${JSON.stringify({ [kind]: recipe })}::jsonb`,
          updated_by: user.userId,
        })
        .where('organization_id', '=', organizationId)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'worksite.recipe_updated',
        targetType: 'organization',
        targetId: organizationId,
        metadata: { kind },
        requestId,
      });
      return this.settings(organizationId, trx);
    });
  }

  // --- From the quote to the order ------------------------------------------

  /** « Il accepte »: the quote becomes one order, once. */
  async orderFromQuote(
    tenant: TenantContext,
    user: AuthContext,
    quoteId: string,
    input: OrderFromQuoteInput,
    requestId: string | null,
  ): Promise<{ orderId: string; replayed: boolean }> {
    if (!roleHasPermission(tenant.role, 'orders.manage'))
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'PERMISSION_DENIED',
        'Votre rôle ne permet pas de prendre une commande.',
      );
    const organizationId = tenant.organizationId;
    if (!UUID_RE.test(quoteId))
      throw notFound('QUOTE_NOT_FOUND', 'Devis introuvable.');
    return this.database.db.transaction().execute(async (trx) => {
      const quote = await trx
        .selectFrom('app.quotes')
        .select([
          'id',
          'number',
          'status',
          'customer_id',
          'lines',
          'subtotal',
          'total',
          'notes',
        ])
        .where('organization_id', '=', organizationId)
        .where('id', '=', quoteId)
        .forUpdate()
        .executeTakeFirst();
      if (!quote) throw notFound('QUOTE_NOT_FOUND', 'Devis introuvable.');
      const existing = await trx
        .selectFrom('app.orders')
        .select(['id', 'status'])
        .where('organization_id', '=', organizationId)
        .where('quote_id', '=', quoteId)
        .executeTakeFirst();
      if (existing?.status === 'cancelled')
        throw conflict(
          'QUOTE_ORDER_CANCELLED',
          'La commande de ce devis a été annulée : faites un nouveau devis.',
        );
      // Touched twice, or from two phones: the same order.
      if (existing) return { orderId: existing.id, replayed: true };
      if (quote.status === 'refused')
        throw conflict('QUOTE_REFUSED', 'Le client a refusé ce devis.');
      const invoice = await trx
        .selectFrom('app.invoices')
        .select('id')
        .where('organization_id', '=', organizationId)
        .where('quote_id', '=', quoteId)
        .where('kind', '=', 'invoice')
        .where('status', '<>', 'cancelled')
        .executeTakeFirst();
      // The same money must not be counted by an invoice and by an order.
      if (invoice)
        throw conflict(
          'QUOTE_ALREADY_INVOICED',
          'Une facture a déjà été faite pour ce devis : encaissez-la.',
        );
      const org = await trx
        .selectFrom('app.organizations')
        .select('timezone')
        .where('id', '=', organizationId)
        .executeTakeFirstOrThrow();
      const day = today(org.timezone);
      if (input.dueOn < day)
        throw invalid('dueOn', 'Choisissez un jour à venir.');
      const total = toNumber(quote.total);
      const lines = await this.orderLines(
        trx,
        organizationId,
        quote.lines,
        total,
      );
      const next = await takeSequenceNumber(
        trx,
        organizationId,
        'order',
        Number(day.slice(0, 4)),
      );
      const number = `C-${day.slice(0, 4)}-${String(next).padStart(4, '0')}`;
      const orderId = randomUUID();
      await trx
        .insertInto('app.orders')
        .values({
          id: orderId,
          organization_id: organizationId,
          number,
          customer_id: quote.customer_id,
          quote_id: quoteId,
          lines: JSON.stringify(lines),
          items_total: total,
          due_on: input.dueOn,
          fulfilment: input.deliveryAddress ? 'delivery' : 'pickup',
          delivery_address: input.deliveryAddress,
          delivery_landmark: input.deliveryLandmark,
          delivery_phone: input.deliveryPhone,
          delivery_fee: 0,
          note: quote.notes.slice(0, 500),
          client_operation_id: input.clientOperationId,
          created_by: user.userId,
        })
        .execute();
      if (quote.status !== 'accepted')
        await trx
          .updateTable('app.quotes')
          .set({ status: 'accepted' })
          .where('organization_id', '=', organizationId)
          .where('id', '=', quoteId)
          .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.created',
        targetType: 'order',
        targetId: orderId,
        metadata: { number, total, quote: quote.number },
        requestId,
      });
      return { orderId, replayed: false };
    });
  }

  private async orderLines(
    trx: Executor,
    organizationId: string,
    lines: DocumentLine[],
    total: number,
  ): Promise<StoredOrderLine[]> {
    const ids = [...new Set(lines.flatMap((line) => line.productId ?? []))];
    const products = new Map(
      (ids.length === 0
        ? []
        : await trx
            .selectFrom('app.products')
            .select(['id', 'name', 'kind', 'status', 'unit'])
            .where('organization_id', '=', organizationId)
            .where('id', 'in', ids)
            .execute()
      ).map((product) => [product.id, product]),
    );
    const totals = shareTotal(
      lines.map((line) => Math.round(line.unitPrice * line.quantity)),
      total,
    );
    return lines.map((line, index) => {
      const product = line.productId ? products.get(line.productId) : null;
      if (line.productId && product?.status !== 'active')
        throw invalid(
          `lines.${index}.productId`,
          `« ${line.label} » n’est plus dans vos produits : changez le devis.`,
        );
      if (product && product.unit !== line.unit)
        throw invalid(
          `lines.${index}.unit`,
          `« ${product.name} » se compte autrement dans vos produits : changez le devis.`,
        );
      return {
        productId: line.productId,
        label: line.label,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: totals[index]!,
        note: '',
        service: product
          ? product.kind === 'service'
          : (SERVICE_UNITS as readonly Unit[]).includes(line.unit),
      };
    });
  }

  // --- Deliveries -----------------------------------------------------------

  private select(executor: Executor, organizationId: string) {
    return executor
      .selectFrom('app.order_deliveries')
      .select([
        'id',
        'order_id',
        'number',
        'status',
        'lines',
        'note',
        'receiver_name',
        'signature',
        'delivered_at',
      ])
      .select(sql<string>`planned_on::text`.as('planned_day'))
      .where('organization_id', '=', organizationId);
  }

  private toDto(row: DeliveryRow, lines: StoredOrderLine[]): DeliveryDto {
    const known = new Map(lines.map((line) => [lineKey(line), line]));
    return {
      id: row.id,
      number: row.number,
      status: row.status,
      plannedOn: row.planned_day,
      lines: row.lines.map(({ key, quantity }) => ({
        key,
        label: known.get(key)?.label ?? key.replace(/^libre:/, ''),
        unit: known.get(key)?.unit ?? 'piece',
        quantity,
      })),
      note: row.note,
      receiverName: row.receiver_name,
      signature: row.signature,
      deliveredAt: row.delivered_at?.toISOString() ?? null,
    };
  }

  async ofOrder(
    executor: Executor,
    organizationId: string,
    orderId: string,
    lines: StoredOrderLine[],
  ): Promise<DeliveryDto[]> {
    const rows = await this.select(executor, organizationId)
      .where('order_id', '=', orderId)
      .orderBy('number')
      .execute();
    return rows.map((row) => this.toDto(row, lines));
  }

  private orders(executor: Executor, organizationId: string) {
    return executor
      .selectFrom('app.orders as o')
      .leftJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 'o.organization_id')
          .onRef('c.id', '=', 'o.customer_id'),
      )
      .leftJoin('app.quotes as q', (join) =>
        join
          .onRef('q.organization_id', '=', 'o.organization_id')
          .onRef('q.id', '=', 'o.quote_id'),
      )
      .select([
        'o.id',
        'o.number',
        'o.lines',
        'o.status',
        'o.quote_id',
        'o.customer_id',
        'o.delivery_address',
        'o.delivery_landmark',
        'o.delivery_phone',
        'c.name as customer_name',
        'c.phone as customer_phone',
        'q.subject',
      ])
      .select(sql<string>`o.due_on::text`.as('due_day'))
      .where('o.organization_id', '=', organizationId);
  }

  private toOrder(
    row: Awaited<
      ReturnType<ReturnType<WorksitesService['orders']>['execute']>
    >[number],
  ): DeliveryOrderDto {
    return {
      id: row.id,
      number: row.number,
      subject: row.subject ?? '',
      customer: row.customer_id
        ? {
            id: row.customer_id,
            name: row.customer_name ?? '',
            phone: row.customer_phone ?? '',
          }
        : null,
      deliveryAddress: row.delivery_address,
      deliveryLandmark: row.delivery_landmark,
      deliveryPhone: row.delivery_phone,
    };
  }

  async board(organizationId: string): Promise<DeliveryBoardDto> {
    const db = this.database.db;
    const [planned, recent, open, org] = await Promise.all([
      this.select(db, organizationId)
        .where('status', '=', 'planned')
        .orderBy('planned_on')
        .orderBy('created_at')
        .execute(),
      this.select(db, organizationId)
        .where('status', '=', 'delivered')
        .orderBy('delivered_at', 'desc')
        .limit(RECENT_SHOWN)
        .execute(),
      this.orders(db, organizationId)
        .where('o.quote_id', 'is not', null)
        .where('o.status', 'in', [
          'received',
          'in_preparation',
          'out_for_delivery',
        ])
        .orderBy('o.due_on')
        .orderBy('o.created_at')
        .limit(OPEN_SHOWN)
        .execute(),
      db
        .selectFrom('app.organizations')
        .select('timezone')
        .where('id', '=', organizationId)
        .executeTakeFirstOrThrow(),
    ]);
    const ids = [
      ...new Set([...planned, ...recent].map((row) => row.order_id)),
    ];
    const named = new Map(
      (ids.length === 0
        ? []
        : await this.orders(db, organizationId)
            .where('o.id', 'in', ids)
            .execute()
      ).map((row) => [row.id, row]),
    );
    const all =
      open.length === 0
        ? []
        : await this.select(db, organizationId)
            .where(
              'order_id',
              'in',
              open.map((order) => order.id),
            )
            .execute();
    const day = today(org.timezone);
    const withOrder = (row: DeliveryRow) => {
      const order = named.get(row.order_id)!;
      return {
        ...this.toDto(row, order.lines),
        // Never sent in a list: it is only shown on its own page.
        signature: null,
        order: this.toOrder(order),
      };
    };
    return {
      planned: planned.map((row) => ({
        ...withOrder(row),
        late: row.planned_day < day,
      })),
      recent: recent.map(withOrder),
      toPlan: open.flatMap((order) => {
        const left = deliveryProgress(
          order.lines,
          all.filter((row) => row.order_id === order.id),
        ).filter((row) => row.left > 0).length;
        return left > 0
          ? [{ order: this.toOrder(order), dueOn: order.due_day, left }]
          : [];
      }),
    };
  }

  async get(organizationId: string, id: string): Promise<DeliveryDetailDto> {
    const db = this.database.db;
    const row = UUID_RE.test(id)
      ? await this.select(db, organizationId)
          .where('id', '=', id)
          .executeTakeFirst()
      : undefined;
    if (!row) throw deliveryNotFound();
    const order = await this.orders(db, organizationId)
      .where('o.id', '=', row.order_id)
      .executeTakeFirstOrThrow();
    const all = await this.ofOrder(db, organizationId, order.id, order.lines);
    return {
      ...this.toDto(row, order.lines),
      order: this.toOrder(order),
      count: all.filter((delivery) => delivery.status !== 'cancelled').length,
      progress: deliveryProgress(order.lines, all),
    };
  }

  /** The order, locked: its deliveries change one at a time. */
  private async lockOrder(trx: Executor, organizationId: string, id: string) {
    const order = UUID_RE.test(id)
      ? await trx
          .selectFrom('app.orders')
          .select(['id', 'number', 'status', 'lines', 'quote_id'])
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .forUpdate()
          .executeTakeFirst()
      : undefined;
    if (!order) throw orderNotFound();
    if (order.status === 'to_confirm')
      throw conflict(
        'ORDER_TO_CONFIRM',
        'Cette commande vient de la vitrine : acceptez-la ou refusez-la d’abord.',
      );
    if (!isOpenOrder(order.status)) throw orderClosed();
    return order;
  }

  private async lockDelivery(
    trx: Executor,
    organizationId: string,
    id: string,
  ) {
    const found = UUID_RE.test(id)
      ? await trx
          .selectFrom('app.order_deliveries')
          .select('order_id')
          .where('organization_id', '=', organizationId)
          .where('id', '=', id)
          .executeTakeFirst()
      : undefined;
    if (!found) throw deliveryNotFound();
    const order = await this.lockOrder(trx, organizationId, found.order_id);
    // Read again once the order is ours.
    const delivery = await this.select(trx, organizationId)
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    return { order, delivery };
  }

  /** What is loaded exists in the order, and is not promised twice. */
  private async checkLoad(
    trx: Executor,
    organizationId: string,
    order: { id: string; lines: StoredOrderLine[] },
    lines: CreateDeliveryInput['lines'],
    exceptId?: string,
  ): Promise<void> {
    const others = await this.select(trx, organizationId)
      .where('order_id', '=', order.id)
      .execute();
    const rows = new Map(
      deliveryProgress(
        order.lines,
        others.filter((delivery) => delivery.id !== exceptId),
      ).map((row) => [row.key, row]),
    );
    lines.forEach(({ key, quantity }, index) => {
      const row = rows.get(key);
      if (!row)
        throw invalid(
          `lines.${index}.key`,
          'Cet article n’est pas dans la commande.',
        );
      const problem = quantityProblem(quantity, row.unit, row.label);
      if (problem) throw invalid(`lines.${index}.quantity`, problem);
      if (quantity > row.left)
        throw invalid(
          `lines.${index}.quantity`,
          `Il reste ${String(row.left).replace('.', ',')} « ${row.label} » à livrer.`,
        );
    });
  }

  /** « Livré » once everything is there, and back when something returns. */
  private async refreshStatus(
    trx: Executor,
    organizationId: string,
    order: { id: string; lines: StoredOrderLine[]; status: OrderStatus },
  ): Promise<void> {
    const rows = deliveryProgress(
      order.lines,
      await this.select(trx, organizationId)
        .where('order_id', '=', order.id)
        .execute(),
    );
    const status: OrderStatus = isAllDelivered(rows)
      ? 'ready'
      : rows.some((row) => row.delivered > 0)
        ? 'in_preparation'
        : 'received';
    if (status === order.status) return;
    await trx
      .updateTable('app.orders')
      .set({ status, workshop_step: null })
      .where('organization_id', '=', organizationId)
      .where('id', '=', order.id)
      .execute();
  }

  async plan(
    tenant: TenantContext,
    user: AuthContext,
    orderId: string,
    input: CreateDeliveryInput,
    requestId: string | null,
  ): Promise<{ id: string; replayed: boolean }> {
    const organizationId = tenant.organizationId;
    return this.database.db.transaction().execute(async (trx) => {
      const previous = await trx
        .selectFrom('app.order_deliveries')
        .select(['id', 'order_id'])
        .where('organization_id', '=', organizationId)
        .where('client_operation_id', '=', input.clientOperationId)
        .executeTakeFirst();
      if (previous) {
        if (previous.order_id !== orderId)
          throw conflict('OPERATION_REUSED', 'Opération déjà utilisée.');
        return { id: previous.id, replayed: true };
      }
      const order = await this.lockOrder(trx, organizationId, orderId);
      await this.checkLoad(trx, organizationId, order, input.lines);
      const last = await trx
        .selectFrom('app.order_deliveries')
        .select((eb) => eb.fn.max('number').as('number'))
        .where('organization_id', '=', organizationId)
        .where('order_id', '=', orderId)
        .executeTakeFirst();
      const number = (last?.number ?? 0) + 1;
      const { id } = await trx
        .insertInto('app.order_deliveries')
        .values({
          organization_id: organizationId,
          order_id: orderId,
          number,
          planned_on: input.plannedOn,
          lines: JSON.stringify(input.lines),
          note: input.note,
          client_operation_id: input.clientOperationId,
          created_by: user.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.record(trx, tenant, user, 'delivery.planned', id, requestId, {
        order: order.number,
        number,
        plannedOn: input.plannedOn,
      });
      return { id, replayed: false };
    });
  }

  async change(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: UpdateDeliveryInput,
    requestId: string | null,
  ): Promise<DeliveryDetailDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const { order, delivery } = await this.lockDelivery(
        trx,
        organizationId,
        id,
      );
      if (delivery.status !== 'planned')
        throw conflict(
          'DELIVERY_CLOSED',
          'Cette livraison est déjà faite ou annulée.',
        );
      await this.checkLoad(trx, organizationId, order, input.lines, id);
      await trx
        .updateTable('app.order_deliveries')
        .set({
          planned_on: input.plannedOn,
          lines: JSON.stringify(input.lines),
          note: input.note,
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.record(trx, tenant, user, 'delivery.changed', id, requestId, {
        order: order.number,
        number: delivery.number,
        plannedOn: input.plannedOn,
      });
    });
    return this.get(organizationId, id);
  }

  /** « Marquer Livré »: the stock goes down with what was unloaded. */
  async complete(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: CompleteDeliveryInput,
    requestId: string | null,
  ): Promise<DeliveryDetailDto> {
    const organizationId = tenant.organizationId;
    // Sent twice after the order was paid: the same answer.
    const known = await this.get(organizationId, id);
    if (known.status === 'delivered') return known;
    await this.database.db.transaction().execute(async (trx) => {
      const { order, delivery } = await this.lockDelivery(
        trx,
        organizationId,
        id,
      );
      if (delivery.status === 'delivered') return;
      if (delivery.status === 'cancelled')
        throw conflict('DELIVERY_CLOSED', 'Cette livraison est annulée.');
      await trx
        .updateTable('app.order_deliveries')
        .set({
          status: 'delivered',
          receiver_name: input.receiverName,
          signature: input.signature ? JSON.stringify(input.signature) : null,
          delivered_at: new Date(),
          delivered_by: user.userId,
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.stock.move(
        trx,
        organizationId,
        user.userId,
        delivery.lines.flatMap(({ key, quantity }) =>
          UUID_RE.test(key) ? [{ productId: key, quantity: -quantity }] : [],
        ),
        `Livraison ${delivery.number}, commande ${order.number}`,
        id,
      );
      await this.refreshStatus(trx, organizationId, order);
      await this.record(trx, tenant, user, 'delivery.done', id, requestId, {
        order: order.number,
        number: delivery.number,
        signed: input.signature !== null,
      });
    });
    return this.get(organizationId, id);
  }

  /** Not leaving any more; or the goods came back, and so does the stock. */
  async cancel(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    requestId: string | null,
  ): Promise<DeliveryDetailDto> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const { order, delivery } = await this.lockDelivery(
        trx,
        organizationId,
        id,
      );
      if (delivery.status === 'cancelled') return;
      if (delivery.status === 'delivered') {
        if (!roleHasPermission(tenant.role, 'orders.cancel'))
          throw new ApiException(
            HttpStatus.FORBIDDEN,
            'PERMISSION_DENIED',
            'Seuls le propriétaire et les gérants reprennent une livraison faite.',
          );
        await this.giveBack(
          trx,
          organizationId,
          user.userId,
          [id],
          `Livraison ${delivery.number} reprise, commande ${order.number}`,
        );
      }
      await trx
        .updateTable('app.order_deliveries')
        .set({ status: 'cancelled' })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await this.refreshStatus(trx, organizationId, order);
      await this.record(
        trx,
        tenant,
        user,
        'delivery.cancelled',
        id,
        requestId,
        {
          order: order.number,
          number: delivery.number,
          from: delivery.status,
        },
      );
    });
    return this.get(organizationId, id);
  }

  /** What these deliveries really took from the stock comes back to it. */
  private async giveBack(
    trx: Executor,
    organizationId: string,
    userId: string,
    deliveryIds: string[],
    reason: string,
  ): Promise<void> {
    const taken = await trx
      .selectFrom('app.stock_movements')
      .select(['product_id', 'delivery_id'])
      .select((eb) => eb.fn.sum<string>('quantity').as('quantity'))
      .where('organization_id', '=', organizationId)
      .where('delivery_id', 'in', deliveryIds)
      .groupBy(['product_id', 'delivery_id'])
      .execute();
    for (const deliveryId of deliveryIds)
      await this.stock.move(
        trx,
        organizationId,
        userId,
        taken
          .filter((row) => row.delivery_id === deliveryId)
          .map((row) => ({
            productId: row.product_id,
            quantity: -toNumber(row.quantity),
          })),
        reason,
        deliveryId,
      );
  }

  /**
   * Before the sale of an order (ADR-072), which takes everything from the
   * stock: what the deliveries took comes back first, in the same
   * transaction, so that it leaves once and a sale cancelled returns all.
   */
  async beforeSale(
    trx: Executor,
    organizationId: string,
    user: AuthContext,
    orderId: string,
  ): Promise<void> {
    const order = await this.lockOrder(trx, organizationId, orderId);
    const deliveries = await this.select(trx, organizationId)
      .where('order_id', '=', orderId)
      .where('status', '<>', 'cancelled')
      .execute();
    if (deliveries.length === 0) return;
    if (!isAllDelivered(deliveryProgress(order.lines, deliveries)))
      throw conflict(
        'NOT_ALL_DELIVERED',
        'Il reste des articles à livrer. Livrez-les, ou arrêtez la commande à ce qui est livré.',
      );
    await this.giveBack(
      trx,
      organizationId,
      user.userId,
      deliveries.map((delivery) => delivery.id),
      `Repris par la vente de la commande ${order.number}`,
    );
  }

  /** « Arrêter là »: the order is only worth what was delivered. */
  async stopAtDelivered(
    tenant: TenantContext,
    user: AuthContext,
    orderId: string,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lockOrder(trx, organizationId, orderId);
      const deliveries = await this.select(trx, organizationId)
        .where('order_id', '=', orderId)
        .execute();
      const progress = deliveryProgress(order.lines, deliveries);
      if (isAllDelivered(progress)) return;
      const left = new Map(progress.map((row) => [row.key, row.delivered]));
      const lines = order.lines.flatMap((line): StoredOrderLine[] => {
        if (!isDeliverable(line)) return [line];
        const key = lineKey(line);
        const quantity = Math.min(line.quantity, left.get(key) ?? 0);
        left.set(
          key,
          Math.round(((left.get(key) ?? 0) - quantity) * 1000) / 1000,
        );
        return quantity > 0
          ? [
              {
                ...line,
                quantity,
                lineTotal: Math.round(
                  (line.lineTotal * quantity) / line.quantity,
                ),
              },
            ]
          : [];
      });
      if (progress.every((row) => row.delivered === 0))
        throw conflict(
          'NOTHING_DELIVERED',
          'Rien n’est encore livré : annulez plutôt la commande.',
        );
      const itemsTotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
      const { paid } = await trx
        .selectFrom('app.order_payments')
        .select(
          sql<string>`coalesce(sum(case kind when 'deposit' then amount else -amount end), 0)`.as(
            'paid',
          ),
        )
        .where('organization_id', '=', organizationId)
        .where('order_id', '=', orderId)
        .executeTakeFirstOrThrow();
      const { default_currency: currency } = await trx
        .selectFrom('app.organizations')
        .select('default_currency')
        .where('id', '=', organizationId)
        .executeTakeFirstOrThrow();
      if (toNumber(paid) > itemsTotal)
        throw conflict(
          'PAID_MORE',
          `Le client a déjà payé ${formatAmount(toNumber(paid), currency)}, plus que ce qui est livré (${formatAmount(itemsTotal, currency)}). Livrez le reste, ou reprenez la livraison et annulez la commande.`,
        );
      await trx
        .updateTable('app.order_deliveries')
        .set({ status: 'cancelled' })
        .where('organization_id', '=', organizationId)
        .where('order_id', '=', orderId)
        .where('status', '=', 'planned')
        .execute();
      await trx
        .updateTable('app.orders')
        .set({
          lines: JSON.stringify(lines),
          items_total: itemsTotal,
          status: 'ready',
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', orderId)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.lines_changed',
        targetType: 'order',
        targetId: orderId,
        metadata: { number: order.number, to: itemsTotal, delivered: true },
        requestId,
      });
    });
  }

  /** An order with goods at the customer's is not cancelled over them. */
  async beforeCancel(
    trx: Executor,
    organizationId: string,
    orderId: string,
  ): Promise<void> {
    const delivered = await trx
      .selectFrom('app.order_deliveries')
      .select('id')
      .where('organization_id', '=', organizationId)
      .where('order_id', '=', orderId)
      .where('status', '=', 'delivered')
      .executeTakeFirst();
    if (delivered)
      throw conflict(
        'ALREADY_DELIVERED',
        'Des articles sont déjà livrés : reprenez la livraison, ou arrêtez la commande à ce qui est livré.',
      );
    await trx
      .updateTable('app.order_deliveries')
      .set({ status: 'cancelled' })
      .where('organization_id', '=', organizationId)
      .where('order_id', '=', orderId)
      .execute();
  }

  /** The lines of an order do not change under a loaded truck. */
  async beforeNewLines(
    trx: Executor,
    organizationId: string,
    orderId: string,
  ): Promise<void> {
    const loaded = await trx
      .selectFrom('app.order_deliveries')
      .select('id')
      .where('organization_id', '=', organizationId)
      .where('order_id', '=', orderId)
      .where('status', '<>', 'cancelled')
      .executeTakeFirst();
    if (loaded)
      throw conflict(
        'DELIVERY_STARTED',
        'Une livraison est prévue ou faite : annulez-la pour changer les articles.',
      );
  }

  private record(
    trx: Executor,
    tenant: TenantContext,
    user: AuthContext,
    action:
      | 'delivery.planned'
      | 'delivery.changed'
      | 'delivery.done'
      | 'delivery.cancelled',
    targetId: string,
    requestId: string | null,
    metadata: Record<string, unknown>,
  ) {
    return this.audit.record(trx, {
      organizationId: tenant.organizationId,
      actorType: 'user',
      actorId: user.userId,
      action,
      targetType: 'order_delivery',
      targetId,
      metadata,
      requestId,
    });
  }
}
