import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  firstNameOf,
  internationalPhone,
  isOpenOrder,
  isPriced,
  orderTotals,
  repairStepOf,
  type AcceptPriceInput,
  type PublicRepairDto,
  type RepairStepInput,
  type UpdateRepairInput,
} from '@nagaw/shared';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import {
  conflict,
  notFound,
  toNumber,
  UUID_RE,
  type Executor,
} from '../catalog/catalog.errors.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { today } from '../common/today.js';
import { DatabaseService } from '../database/database.service.js';

const repairNotFound = () =>
  notFound('ORDER_NOT_FOUND', 'Réparation introuvable.');
const linkLost = () =>
  notFound('ORDER_NOT_FOUND', 'Réparation introuvable. Vérifiez le lien.');
const closed = () =>
  conflict(
    'ORDER_CLOSED',
    'Cette réparation est déjà rendue ou annulée : elle ne change plus.',
  );
const priceMissing = () =>
  conflict('PRICE_MISSING', 'Donnez d’abord le prix de la réparation.');
const priceChanged = () =>
  conflict('PRICE_CHANGED', 'Le prix a changé. Regardez-le à nouveau.');

/** « Mme Sarr »: a title is not a first name; nothing is said then. */
const TITLE = /^(?:mme|mlle|m|mr|dr|pr|madame|monsieur|mademoiselle)\.?$/i;

/**
 * The bench of a phone shop (ADR-091): the device, the steps, the price
 * the customer agreed to. The money stays in the order (ADR-072).
 */
@Injectable()
export class RepairsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** The order and its device, locked for a change. */
  private async lock(trx: Executor, organizationId: string, id: string) {
    if (!UUID_RE.test(id)) throw repairNotFound();
    const row = await trx
      .selectFrom('app.orders as o')
      .innerJoin('app.order_repairs as r', (join) =>
        join
          .onRef('r.organization_id', '=', 'o.organization_id')
          .onRef('r.order_id', '=', 'o.id'),
      )
      .select([
        'o.id',
        'o.number',
        'o.status',
        'o.lines',
        'o.items_total',
        'o.delivery_fee',
        'r.step',
        'r.under_warranty',
        'r.accepted_total',
      ])
      .where('o.organization_id', '=', organizationId)
      .where('o.id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw repairNotFound();
    if (!isOpenOrder(row.status)) throw closed();
    return row;
  }

  async setStep(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    { step }: RepairStepInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      const from = repairStepOf(order.status, order.step);
      if (from === step) return;
      await trx
        .updateTable('app.orders')
        .set({
          status:
            step === 'received' || step === 'ready' ? step : 'in_preparation',
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await trx
        .updateTable('app.order_repairs')
        .set({ step: step === 'diagnosis' || step === 'repair' ? step : null })
        .where('organization_id', '=', organizationId)
        .where('order_id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'order.status_changed',
        targetType: 'order',
        targetId: id,
        metadata: { number: order.number, from, to: step },
        requestId,
      });
    });
  }

  async update(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: UpdateRepairInput,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      const { accessories, ...fields } = input;
      await trx
        .updateTable('app.order_repairs')
        .set({
          ...fields,
          ...(accessories && { accessories: JSON.stringify(accessories) }),
        })
        .where('organization_id', '=', organizationId)
        .where('order_id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'repair.updated',
        targetType: 'order',
        targetId: id,
        metadata: { number: order.number, fields: Object.keys(input) },
        requestId,
      });
    });
  }

  /** « Sous garantie »: the same work, for nothing; and back. */
  async setWarranty(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    underWarranty: boolean,
    requestId: string | null,
  ): Promise<void> {
    const organizationId = tenant.organizationId;
    await this.database.db.transaction().execute(async (trx) => {
      const order = await this.lock(trx, organizationId, id);
      if (order.under_warranty === underWarranty) return;
      if (underWarranty) {
        const payments = await trx
          .selectFrom('app.order_payments')
          .select(['kind', 'amount'])
          .where('organization_id', '=', organizationId)
          .where('order_id', '=', id)
          .execute();
        const { paid } = orderTotals({
          itemsTotal: 0,
          deliveryFee: 0,
          payments: payments.map((p) => ({
            kind: p.kind,
            amount: toNumber(p.amount),
          })),
        });
        if (paid > 0)
          throw conflict(
            'ALREADY_PAID',
            'Une avance est déjà reçue : annulez cette réparation pour la rendre, puis déposez le téléphone à nouveau, sous garantie.',
          );
      }
      const lines = order.lines.map((line) =>
        underWarranty
          ? {
              ...line,
              // What it is worth, to come back to it.
              unitPrice: Math.round(line.lineTotal / line.quantity),
              lineTotal: 0,
              // Free: there is no price to wait for.
              ...(line.priceToSet ? { priceToSet: false } : {}),
            }
          : {
              ...line,
              lineTotal: Math.round(line.unitPrice * line.quantity),
              ...(line.priceToSet === false && line.unitPrice === 0
                ? { priceToSet: true }
                : {}),
            },
      );
      await trx
        .updateTable('app.orders')
        .set({
          lines: JSON.stringify(lines),
          items_total: lines.reduce((sum, line) => sum + line.lineTotal, 0),
        })
        .where('organization_id', '=', organizationId)
        .where('id', '=', id)
        .execute();
      await trx
        .updateTable('app.order_repairs')
        .set({ under_warranty: underWarranty })
        .where('organization_id', '=', organizationId)
        .where('order_id', '=', id)
        .execute();
      await this.audit.record(trx, {
        organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'repair.warranty_set',
        targetType: 'order',
        targetId: id,
        metadata: { number: order.number, underWarranty },
        requestId,
      });
    });
  }

  /** Said yes: at the counter, or by the link of the customer. */
  private async recordAccepted(
    trx: Executor,
    organizationId: string,
    id: string,
    total: number,
    by: { kind: 'shop'; userId: string } | { kind: 'link' },
    requestId: string | null,
  ): Promise<void> {
    const order = await this.lock(trx, organizationId, id);
    if (!isPriced(order)) throw priceMissing();
    const current = toNumber(order.items_total) + toNumber(order.delivery_fee);
    if (current !== total) throw priceChanged();
    // Touched twice, or already said at the counter: the first yes stays.
    if (
      order.accepted_total !== null &&
      toNumber(order.accepted_total) === total
    )
      return;
    await trx
      .updateTable('app.order_repairs')
      .set({
        accepted_total: total,
        accepted_at: new Date(),
        accepted_by: by.kind,
      })
      .where('organization_id', '=', organizationId)
      .where('order_id', '=', id)
      .execute();
    await this.audit.record(trx, {
      organizationId,
      actorType: by.kind === 'shop' ? 'user' : 'system',
      actorId: by.kind === 'shop' ? by.userId : null,
      action: 'repair.price_accepted',
      targetType: 'order',
      targetId: id,
      metadata: { number: order.number, total, by: by.kind },
      requestId,
    });
  }

  accept(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    { total }: AcceptPriceInput,
    requestId: string | null,
  ): Promise<void> {
    return this.database.db
      .transaction()
      .execute((trx) =>
        this.recordAccepted(
          trx,
          tenant.organizationId,
          id,
          total,
          { kind: 'shop', userId: user.userId },
          requestId,
        ),
      );
  }

  // --- The page of the customer ---------------------------------------------

  private async byToken(token: string) {
    if (!/^[0-9a-f]{40}$/.test(token)) throw linkLost();
    const row = await this.database.db
      .selectFrom('app.orders as o')
      .innerJoin('app.order_repairs as r', (join) =>
        join
          .onRef('r.organization_id', '=', 'o.organization_id')
          .onRef('r.order_id', '=', 'o.id'),
      )
      .innerJoin('app.organizations as g', 'g.id', 'o.organization_id')
      .innerJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 'o.organization_id')
          .onRef('c.id', '=', 'o.customer_id'),
      )
      .select([
        'o.id',
        'o.organization_id',
        'o.number',
        'o.status',
        'o.lines',
        'o.items_total',
        'o.delivery_fee',
        'o.due_time',
        sql<string>`o.due_on::text`.as('due_day'),
        'r.device',
        'r.step',
        'r.under_warranty',
        'r.accepted_total',
        'r.accepted_at',
        'c.name as customer_name',
        'g.name as shop_name',
        'g.phone',
        'g.phone_country_code',
        'g.storefront_whatsapp',
        'g.default_currency',
        'g.timezone',
      ])
      .where(
        'o.tracking_token_hash',
        '=',
        createHash('sha256').update(token).digest('hex'),
      )
      .where('g.status', '=', 'active')
      .executeTakeFirst();
    if (!row) throw linkLost();
    return row;
  }

  async publicRepair(token: string): Promise<PublicRepairDto> {
    const row = await this.byToken(token);
    const payments = await this.database.db
      .selectFrom('app.order_payments')
      .select(['kind', 'amount'])
      .where('organization_id', '=', row.organization_id)
      .where('order_id', '=', row.id)
      .execute();
    const { total, remaining } = orderTotals({
      itemsTotal: toNumber(row.items_total),
      deliveryFee: toNumber(row.delivery_fee),
      payments: payments.map((p) => ({
        kind: p.kind,
        amount: toNumber(p.amount),
      })),
    });
    const open = isOpenOrder(row.status);
    const priced = isPriced(row);
    const firstName = firstNameOf(row.customer_name);
    return {
      shopName: row.shop_name,
      whatsapp: internationalPhone(
        row.storefront_whatsapp || row.phone,
        row.phone_country_code,
      ),
      number: row.number,
      firstName: TITLE.test(firstName) ? '' : firstName,
      device: row.device,
      state: open
        ? 'open'
        : row.status === 'delivered'
          ? 'delivered'
          : 'cancelled',
      step: repairStepOf(row.status, row.step),
      lines: row.lines.map((line) => ({
        label: line.label,
        amount: line.lineTotal,
      })),
      priced,
      underWarranty: row.under_warranty,
      total,
      remaining: open ? remaining : 0,
      acceptedAt:
        priced &&
        row.accepted_at &&
        row.accepted_total !== null &&
        toNumber(row.accepted_total) === total
          ? row.accepted_at.toISOString()
          : null,
      dueOn: row.due_day,
      dueTime: row.due_time?.slice(0, 5) ?? null,
      currency: row.default_currency,
      timezone: row.timezone,
      today: today(row.timezone),
    };
  }

  async acceptByLink(
    token: string,
    { total }: AcceptPriceInput,
    requestId: string | null,
  ): Promise<PublicRepairDto> {
    const row = await this.byToken(token);
    await this.database.db
      .transaction()
      .execute((trx) =>
        this.recordAccepted(
          trx,
          row.organization_id,
          row.id,
          total,
          { kind: 'link' },
          requestId,
        ),
      );
    return this.publicRepair(token);
  }
}
