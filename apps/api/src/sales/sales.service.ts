import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  baseQuantityOf,
  computeSaleTotals,
  conversionOf,
  pricingOf,
  formatAmount,
  paymentProblem,
  reductionBasisPoints,
  recipeCost,
  roleHasPermission,
  UNITS,
  type CancelSaleInput,
  type CreateSaleInput,
  type MySalesStatsDto,
  type PaymentMethod,
  type SaleDto,
  type SaleListItemDto,
  type SaleListQuery,
  type SalesDaySummaryDto,
} from '@nagaw/shared';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service.js';
import { pageOf } from '../common/page.js';
import { ApiException } from '../common/api-exception.js';
import type { AuthContext, TenantContext } from '../common/request-context.js';
import { today } from '../common/today.js';
import { DatabaseService } from '../database/database.service.js';
import { pgErrorCode, UNIQUE_VIOLATION } from '../database/pg-errors.js';
import {
  conflict,
  invalid,
  notFound,
  toNullableNumber,
  toNumber,
  UUID_RE,
  type Executor,
} from '../catalog/catalog.errors.js';
import {
  AlertsService,
  type StockChange,
} from '../notifications/alerts.service.js';
import { balances } from './customers.service.js';
import { StockMovesService } from './stock-moves.service.js';

/** A sale recorded on a device, possibly offline (ADR-020, ADR-025). */
export interface DeviceSale {
  deviceId: string;
  deviceTicket: string;
  occurredAt: Date;
  /** Catalogue prices the seller saw, line by line (see priceBasis). */
  unitPrices: number[];
  /**
   * Who sold, when someone else delivers the sale (ADR-053). It only
   * names the seller: the rules stay those of the person who delivers.
   */
  soldBy?: string;
}

/** A line sold under its purchase price (ADR-038). */
export interface BelowCostLine {
  name: string;
  /** What the line pays below its cost. */
  loss: number;
}

function saleNotFound(): ApiException {
  return notFound('SALE_NOT_FOUND', 'Vente introuvable.');
}

/** Rounds away floating-point noise on quantities with 3 decimals. */
const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** Sellers only see their own sales; managers and the reader see all. */
function sellerScope(tenant: TenantContext, user: AuthContext): string | null {
  return roleHasPermission(tenant.role, 'sales.read_all') ? null : user.userId;
}

@Injectable()
export class SalesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly alerts: AlertsService,
    private readonly stock: StockMovesService,
  ) {}

  // -------------------------------------------------------------------------
  // Reading
  // -------------------------------------------------------------------------

  private async find(
    executor: Executor,
    organizationId: string,
    id: string,
    sellerId: string | null,
  ): Promise<SaleDto> {
    if (!UUID_RE.test(id)) throw saleNotFound();
    let query = executor
      .selectFrom('app.sales as s')
      .innerJoin('app.user_profiles as u', 'u.id', 's.seller_id')
      .leftJoin('app.user_profiles as x', 'x.id', 's.cancelled_by')
      .leftJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 's.organization_id')
          .onRef('c.id', '=', 's.customer_id'),
      )
      .leftJoin('app.orders as o', (join) =>
        join
          .onRef('o.organization_id', '=', 's.organization_id')
          .onRef('o.sale_id', '=', 's.id'),
      )
      .selectAll('s')
      .select([
        'o.number as order_number',
        'u.contact as seller_email',
        'x.contact as cancelled_by_email',
        'c.name as customer_name',
        'c.phone as customer_phone',
      ])
      .where('s.organization_id', '=', organizationId)
      .where('s.id', '=', id);
    if (sellerId) query = query.where('s.seller_id', '=', sellerId);
    const sale = await query.executeTakeFirst();
    if (!sale) throw saleNotFound();

    const [lines, payments] = await Promise.all([
      executor
        .selectFrom('app.sale_lines')
        .selectAll()
        .where('organization_id', '=', organizationId)
        .where('sale_id', '=', id)
        .orderBy('position')
        .execute(),
      executor
        .selectFrom('app.sale_payments')
        .selectAll()
        .where('organization_id', '=', organizationId)
        .where('sale_id', '=', id)
        .orderBy('id')
        .execute(),
    ]);
    return {
      id: sale.id,
      saleNumber: sale.sale_number,
      status: sale.status,
      customer:
        sale.customer_id && sale.customer_name !== null
          ? {
              id: sale.customer_id,
              name: sale.customer_name,
              phone: sale.customer_phone ?? '',
            }
          : null,
      seller: { userId: sale.seller_id, email: sale.seller_email },
      lines: lines.map((line) => ({
        position: line.position,
        productId: line.product_id,
        label: line.label,
        unit: line.unit,
        productUnitId: line.product_unit_id,
        unitLabel: line.unit_label,
        unitFactor: toNumber(line.unit_factor),
        priceBasis: line.price_basis,
        unitPrice: toNumber(line.unit_price),
        quantity: toNumber(line.quantity),
        baseQuantity: toNumber(line.base_quantity),
        listTotal: toNumber(line.list_total ?? line.line_total),
        lineTotal: toNumber(line.line_total),
        taxRateBasisPoints: line.tax_rate_basis_points,
        taxAmount: toNumber(line.tax_amount),
      })),
      payments: payments.map((payment) => ({
        method: payment.method,
        provider: payment.provider,
        reference: payment.reference,
        amount: toNumber(payment.amount),
        ...(payment.from_order ? { fromOrder: true } : {}),
      })),
      orderNumber: sale.order_number,
      subtotal: toNumber(sale.subtotal),
      discount: toNumber(sale.discount),
      total: toNumber(sale.total),
      taxTotal: toNumber(sale.tax_total),
      cashReceived: toNullableNumber(sale.cash_received),
      changeGiven: toNullableNumber(sale.change_given),
      occurredAt: sale.occurred_at.toISOString(),
      deviceTicket: sale.device_ticket,
      priceReview: sale.price_review,
      stockReview: sale.stock_review,
      cancellation:
        sale.cancelled_at && sale.cancelled_by && sale.cancel_reason
          ? {
              at: sale.cancelled_at.toISOString(),
              by: {
                userId: sale.cancelled_by,
                email: sale.cancelled_by_email ?? '',
              },
              reason: sale.cancel_reason,
            }
          : null,
    };
  }

  get(tenant: TenantContext, user: AuthContext, id: string): Promise<SaleDto> {
    return this.find(
      this.database.db,
      tenant.organizationId,
      id,
      sellerScope(tenant, user),
    );
  }

  /** Bounds of a calendar day in the shop's time zone. */
  private async dayOf(organizationId: string, day: string | undefined) {
    const { timezone } = await this.database.db
      .selectFrom('app.organizations')
      .select('timezone')
      .where('id', '=', organizationId)
      .executeTakeFirstOrThrow();
    return { day: day ?? today(timezone), timezone };
  }

  async list(
    tenant: TenantContext,
    user: AuthContext,
    query: SaleListQuery,
  ): Promise<SaleListItemDto[]> {
    const sellerId = sellerScope(tenant, user);
    let rows = this.database.db
      .selectFrom('app.sales as s')
      .innerJoin('app.user_profiles as u', 'u.id', 's.seller_id')
      .leftJoin('app.customers as c', (join) =>
        join
          .onRef('c.organization_id', '=', 's.organization_id')
          .onRef('c.id', '=', 's.customer_id'),
      )
      .select([
        's.id',
        's.sale_number',
        's.status',
        's.total',
        's.occurred_at',
        's.device_ticket',
        's.price_review',
        's.stock_review',
        'u.contact as seller_email',
        'c.name as customer_name',
      ])
      .select([
        sql<string>`(select count(*) from app.sale_lines l where l.organization_id = s.organization_id and l.sale_id = s.id)`.as(
          'item_count',
        ),
        sql<
          PaymentMethod[]
        >`(select array_agg(distinct p.method) from app.sale_payments p where p.organization_id = s.organization_id and p.sale_id = s.id)`.as(
          'methods',
        ),
      ])
      .where('s.organization_id', '=', tenant.organizationId)
      .orderBy('s.occurred_at', 'desc')
      .orderBy('s.id', 'desc');
    if (!query.all) {
      const bounds = await this.dayOf(tenant.organizationId, query.day);
      rows = query.month
        ? rows.where(
            sql<string>`to_char(s.occurred_at at time zone ${bounds.timezone}, 'YYYY-MM')`,
            '=',
            query.month,
          )
        : rows.where(
            sql<string>`(s.occurred_at at time zone ${bounds.timezone})::date::text`,
            '=',
            bounds.day,
          );
    }
    if (sellerId) rows = rows.where('s.seller_id', '=', sellerId);
    return (await pageOf(rows, query, 500).execute()).map((row) => ({
      id: row.id,
      saleNumber: row.sale_number,
      status: row.status,
      customerName: row.customer_name,
      sellerEmail: row.seller_email,
      itemCount: Number(row.item_count),
      total: toNumber(row.total),
      methods: row.methods ?? [],
      occurredAt: row.occurred_at.toISOString(),
      deviceTicket: row.device_ticket,
      priceReview: row.price_review,
      stockReview: row.stock_review,
    }));
  }

  async summary(
    tenant: TenantContext,
    user: AuthContext,
    query: { day?: string; month?: string },
  ): Promise<SalesDaySummaryDto> {
    const month = query.month ?? null;
    const bounds = await this.dayOf(
      tenant.organizationId,
      month ? `${month}-01` : query.day,
    );
    const sellerId = sellerScope(tenant, user);
    // A day, or a whole month (ADR-082), in the shop's time zone.
    const onDay = month
      ? sql<string>`to_char(s.occurred_at at time zone ${bounds.timezone}, 'YYYY-MM')`
      : sql<string>`(s.occurred_at at time zone ${bounds.timezone})::date::text`;
    const period = month ?? bounds.day;
    let sales = this.database.db
      .selectFrom('app.sales as s')
      .select([
        sql<string>`count(*) filter (where s.status = 'completed')`.as('count'),
        sql<string>`coalesce(sum(s.total) filter (where s.status = 'completed'), 0)`.as(
          'total',
        ),
        sql<string>`count(*) filter (where s.status = 'cancelled')`.as(
          'cancelled',
        ),
      ])
      .where('s.organization_id', '=', tenant.organizationId)
      .where(onDay, '=', period);
    let methods = this.database.db
      .selectFrom('app.sale_payments as p')
      .innerJoin('app.sales as s', (join) =>
        join
          .onRef('s.organization_id', '=', 'p.organization_id')
          .onRef('s.id', '=', 'p.sale_id'),
      )
      .select(['p.method'])
      .select((eb) => eb.fn.sum<string>('p.amount').as('amount'))
      .where('s.organization_id', '=', tenant.organizationId)
      .where('s.status', '=', 'completed')
      .where(onDay, '=', period)
      .groupBy('p.method');
    if (sellerId) {
      sales = sales.where('s.seller_id', '=', sellerId);
      methods = methods.where('s.seller_id', '=', sellerId);
    }
    const [totals, byMethodRows] = await Promise.all([
      sales.executeTakeFirstOrThrow(),
      methods.execute(),
    ]);
    const byMethod: Record<PaymentMethod, number> = {
      cash: 0,
      mobile_money: 0,
      card: 0,
      credit: 0,
    };
    for (const row of byMethodRows) byMethod[row.method] = toNumber(row.amount);
    return {
      day: bounds.day,
      month,
      count: Number(totals.count),
      total: toNumber(totals.total),
      byMethod,
      cancelledCount: Number(totals.cancelled),
    };
  }

  /**
   * The caller's own figures (ADR-036): today, the last 7 days and their
   * best products. Always limited to the caller's sales, whatever the role.
   */
  async myStats(
    tenant: TenantContext,
    user: AuthContext,
  ): Promise<MySalesStatsDto> {
    const { day, timezone } = await this.dayOf(
      tenant.organizationId,
      undefined,
    );
    const start = new Date(`${day}T12:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 6);
    const from = start.toISOString().slice(0, 10);
    const localDay = sql<string>`(s.occurred_at at time zone ${timezone})::date`;
    const mine = this.database.db
      .selectFrom('app.sales as s')
      .where('s.organization_id', '=', tenant.organizationId)
      .where('s.seller_id', '=', user.userId)
      .where('s.status', '=', 'completed')
      .where(localDay, '>=', sql<string>`${from}::date`)
      .where(localDay, '<=', sql<string>`${day}::date`);
    const [byDay, top] = await Promise.all([
      mine
        .select(sql<string>`${localDay}::text`.as('day'))
        .select([
          sql<string>`count(*)`.as('count'),
          sql<string>`sum(s.total)`.as('total'),
        ])
        // By position: the bound time zone makes each copy of the
        // expression a different one for Postgres.
        .groupBy(sql`1`)
        .execute(),
      mine
        .innerJoin('app.sale_lines as l', (join) =>
          join
            .onRef('l.organization_id', '=', 's.organization_id')
            .onRef('l.sale_id', '=', 's.id'),
        )
        .select(['l.product_id', sql<string>`max(l.label)`.as('label')])
        .select([
          // In the stock unit: sacks and kilos add up (ADR-038).
          sql<string>`sum(l.base_quantity)`.as('quantity'),
          sql<string>`sum(l.line_total)`.as('total'),
        ])
        .groupBy('l.product_id')
        .orderBy(sql`sum(l.line_total)`, 'desc')
        .limit(5)
        .execute(),
    ]);
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + index);
      const key = date.toISOString().slice(0, 10);
      const row = byDay.find((r) => r.day === key);
      return {
        day: key,
        count: row ? Number(row.count) : 0,
        total: row ? toNumber(row.total) : 0,
      };
    });
    const count = days.reduce((sum, d) => sum + d.count, 0);
    const total = days.reduce((sum, d) => sum + d.total, 0);
    return {
      today: days.at(-1)!,
      days,
      week: {
        count,
        total,
        averageBasket: count > 0 ? Math.round(total / count) : 0,
      },
      topProducts: top.map((row) => ({
        productId: row.product_id,
        label: row.label,
        quantity: toNumber(row.quantity),
        total: toNumber(row.total),
      })),
    };
  }

  // -------------------------------------------------------------------------
  // Recording a sale
  // -------------------------------------------------------------------------

  async create(
    tenant: TenantContext,
    user: AuthContext,
    input: CreateSaleInput,
    requestId: string | null,
    /** Set for a sale coming from a device: its prices, ticket and time. */
    device?: DeviceSale,
    /**
     * The handover of an order (ADR-072): its first `deposits` payments
     * were received before, and `onRecorded` closes the order in the same
     * transaction as the sale.
     */
    order?: {
      deposits: number;
      /** A repair under the guarantee is worth nothing (ADR-091). */
      free?: boolean;
      /** What must happen first, once we know it is not a replay. */
      onStart?: (trx: Executor) => Promise<void>;
      onRecorded: (trx: Executor, saleId: string) => Promise<void>;
    },
  ): Promise<{ sale: SaleDto; replayed: boolean }> {
    try {
      return await this.database.db.transaction().execute(async (trx) => {
        // Serializes the sales of a shop: ticket numbers have no gap.
        const org = await trx
          .selectFrom('app.organizations')
          .select([
            'next_sale_number',
            'seller_can_sell_below_cost',
            'default_currency',
            'credit_near_limit_percent',
          ])
          .where('id', '=', tenant.organizationId)
          .forUpdate()
          .executeTakeFirstOrThrow();

        const previous = await trx
          .selectFrom('app.sales')
          .select('id')
          .where('organization_id', '=', tenant.organizationId)
          .where('client_operation_id', '=', input.clientOperationId)
          .executeTakeFirst();
        if (previous)
          return {
            sale: await this.find(
              trx,
              tenant.organizationId,
              previous.id,
              null,
            ),
            replayed: true,
          };

        await order?.onStart?.(trx);

        // Online, prices come from the catalogue, never from the device. A
        // sale made offline keeps the prices the customer paid; they are
        // compared with the catalogue below (price review).
        const ids = [...new Set(input.lines.map((line) => line.productId))];
        const products = await trx
          .selectFrom('app.products as p')
          .leftJoin('app.tax_rates as t', (join) =>
            join
              .onRef('t.organization_id', '=', 'p.organization_id')
              .onRef('t.id', '=', 'p.tax_rate_id'),
          )
          .select([
            'p.id',
            'p.name',
            'p.unit',
            'p.sale_price',
            'p.purchase_price',
            'p.track_stock',
            'p.status',
            'p.low_stock_threshold',
            'p.open_price',
            'p.system_role',
            't.rate_basis_points',
          ])
          .where('p.organization_id', '=', tenant.organizationId)
          .where('p.id', 'in', ids)
          .execute();
        const byId = new Map(products.map((p) => [p.id, p]));
        const recipes = await this.recipes(trx, tenant.organizationId, ids);
        // Cost of one stock unit: the recipe of a dish (ADR-092), else the
        // purchase price.
        const costOf = (product: {
          id: string;
          purchase_price: string | null;
        }) =>
          recipes.get(product.id)?.cost ??
          toNullableNumber(product.purchase_price);
        // Selling units (ADR-038): « sac de 50 kg » takes 50 kg of stock.
        const unitIds = [
          ...new Set(input.lines.flatMap((l) => l.productUnitId ?? [])),
        ];
        const units =
          unitIds.length === 0
            ? []
            : await trx
                .selectFrom('app.product_units')
                .select([
                  'id',
                  'product_id',
                  'label',
                  'factor',
                  'sale_price',
                  'allows_decimals',
                  'status',
                ])
                .where('organization_id', '=', tenant.organizationId)
                .where('id', 'in', unitIds)
                .execute();
        const unitById = new Map(units.map((u) => [u.id, u]));
        const lines = input.lines.map((line, index) => {
          const product = byId.get(line.productId);
          // Offline, a product archived since the sale is still accepted.
          if (!product || (!device && product.status !== 'active'))
            throw invalid(
              `lines.${index}.productId`,
              'Produit inconnu ou archivé.',
            );
          // What the line is sold in: the stock unit, a standard conversion
          // (« g » of a product counted in kg) or a selling unit.
          const unit = line.productUnitId
            ? unitById.get(line.productUnitId)
            : null;
          if (
            unit === undefined ||
            (unit &&
              (unit.product_id !== product.id ||
                (!device && unit.status !== 'active')))
          )
            throw invalid(
              `lines.${index}.productUnitId`,
              `Unité de vente inconnue ou retirée pour « ${product.name} ».`,
            );
          const conversion = line.conversion
            ? conversionOf(product.unit, line.conversion)
            : null;
          if (line.conversion && !conversion)
            throw invalid(
              `lines.${index}.conversion`,
              `« ${product.name} » ne se vend pas en ${line.conversion}.`,
            );
          const option = unit
            ? {
                label: unit.label,
                factor: toNumber(unit.factor),
                allowsDecimals: unit.allows_decimals,
                price:
                  unit.sale_price === null ? null : toNumber(unit.sale_price),
              }
            : conversion
              ? {
                  label: conversion.label,
                  factor: conversion.factor,
                  allowsDecimals: conversion.decimals,
                  price: null,
                }
              : {
                  label: null,
                  factor: 1,
                  allowsDecimals: UNITS[product.unit].decimals,
                  price: toNumber(product.sale_price),
                };
          const named = option.label ?? UNITS[product.unit].label;
          if (!option.allowsDecimals && !Number.isInteger(line.quantity))
            throw invalid(
              `lines.${index}.quantity`,
              `Nombre entier attendu pour « ${product.name} » (${named}).`,
            );
          const baseQuantity = baseQuantityOf(line.quantity, option.factor);
          if (baseQuantity === null)
            throw invalid(
              `lines.${index}.quantity`,
              `Quantité trop précise pour « ${product.name} » (${named}).`,
            );
          // What the seller typed for « Vente au montant » names the line.
          // Only a product of the caisse (« Vente au montant », the
          // delivery fee) takes the words typed for it.
          if (line.label !== null && product.system_role === null)
            throw invalid(
              `lines.${index}.label`,
              `« ${product.name} » garde son nom sur le ticket.`,
            );
          const pricing = pricingOf(
            option,
            toNumber(product.sale_price),
            line.quantity,
          );
          // A price typed at each sale (ADR-069): the seller's price is the
          // price, in the stock unit, never a negotiation nor a difference.
          if (product.open_price) {
            if (unit || conversion)
              throw invalid(
                `lines.${index}.productUnitId`,
                `Le prix de « ${product.name} » se tape pour l’article entier.`,
              );
            // The amount typed for the line, else (an older phone) its
            // price for one.
            const typed =
              line.agreedTotal !== null
                ? line.agreedTotal / line.quantity
                : device
                  ? device.unitPrices[index]!
                  : null;
            if (typed === null || typed < 0 || (typed === 0 && !order?.free))
              throw invalid(
                `lines.${index}.agreedTotal`,
                `Tapez le prix de « ${line.label ?? product.name} ».`,
              );
            return {
              line,
              product,
              unit,
              label: option.label,
              factor: option.factor,
              baseQuantity,
              basis: 'unit' as const,
              pricedQuantity: line.quantity,
              unitPrice: typed,
              catalogPrice: typed,
              unitCost: costOf(product),
            };
          }
          return {
            line,
            product,
            unit,
            label: option.label,
            factor: option.factor,
            baseQuantity,
            basis: pricing.basis,
            pricedQuantity: pricing.pricedQuantity,
            unitPrice: device ? device.unitPrices[index]! : pricing.unitPrice,
            catalogPrice: pricing.unitPrice,
            // Cost of one stock unit, × base_quantity for the margin.
            unitCost: costOf(product),
          };
        });
        // A negotiated amount is the seller's choice, not a difference to
        // check: only catalogue prices are compared (ADR-025, ADR-038).
        const priceReview = lines.some((l) => l.unitPrice !== l.catalogPrice);

        const totals = computeSaleTotals(
          lines.map(({ line, product, unitPrice, pricedQuantity }) => ({
            unitPrice,
            quantity: pricedQuantity,
            taxRateBasisPoints: product.rate_basis_points,
            agreedTotal: line.agreedTotal,
          })),
          input.discount,
        );
        if (input.discount > totals.subtotal)
          throw invalid(
            'discount',
            'La remise dépasse le montant de la vente.',
          );
        if (!device && totals.total !== input.expectedTotal)
          throw new ApiException(
            HttpStatus.CONFLICT,
            'PRICE_CHANGED',
            `Les prix ont changé : le total est maintenant de ${formatAmount(totals.total, org.default_currency)}.`,
            [{ path: 'expectedTotal', message: String(totals.total) }],
          );
        // Negotiated prices and discount together, against the limit of
        // this person, if the shop set one (ADR-038).
        const membership = await trx
          .selectFrom('app.organization_memberships')
          .select('max_discount_basis_points')
          .where('organization_id', '=', tenant.organizationId)
          .where('user_id', '=', user.userId)
          .executeTakeFirst();
        const limit = membership?.max_discount_basis_points ?? null;
        if (
          limit !== null &&
          reductionBasisPoints(totals.listSubtotal, totals.total) > limit
        )
          throw new ApiException(
            HttpStatus.FORBIDDEN,
            'DISCOUNT_NOT_ALLOWED',
            `Vous ne pouvez pas baisser les prix de plus de ${limit / 100} % : demandez au propriétaire ou à un gérant.`,
          );

        // Under the purchase price: refused to a seller unless the shop
        // allows it; the managers are told otherwise (ADR-038).
        const belowCost: BelowCostLine[] = lines.flatMap(
          ({ product, unitCost, baseQuantity }, index) => {
            if (unitCost === null) return [];
            const loss =
              Math.round(unitCost * baseQuantity) - totals.lines[index]!.paid;
            return loss > 0 ? [{ name: product.name, loss }] : [];
          },
        );
        if (
          belowCost.length > 0 &&
          !org.seller_can_sell_below_cost &&
          !roleHasPermission(tenant.role, 'sales.cancel')
        )
          throw new ApiException(
            HttpStatus.FORBIDDEN,
            'BELOW_COST_NOT_ALLOWED',
            `« ${belowCost[0]!.name} » serait vendu sous son prix d’achat (${formatAmount(belowCost[0]!.loss, org.default_currency)} de perte) : demandez au propriétaire ou à un gérant.`,
          );

        // Deposits of an order were received before (ADR-072): the rest
        // is what is paid now, and the change is given on it only.
        const fresh = input.payments.slice(order?.deposits ?? 0);
        const already = input.payments
          .slice(0, order?.deposits ?? 0)
          .reduce((sum, p) => sum + p.amount, 0);
        const problem = paymentProblem({
          total: totals.total - already,
          payments: fresh,
          cashReceived: input.cashReceived,
          customerId: input.customerId,
        });
        if (problem) throw invalid(problem.path, problem.message);
        const customer = await this.assertCustomer(
          trx,
          tenant.organizationId,
          input,
          org.default_currency,
        );

        // The server checks the stock it knows (ADR-036). A sale already
        // made is never refused for it (ADR-024): it is flagged for the
        // managers instead, who are told.
        const sold = new Map<string, number>();
        for (const { product, baseQuantity } of lines)
          if (product.track_stock)
            sold.set(
              product.id,
              round3((sold.get(product.id) ?? 0) + baseQuantity),
            );
        const stockBefore = new Map<string, number>();
        if (sold.size > 0)
          for (const row of await trx
            .selectFrom('app.stock_movements')
            .select('product_id')
            .select((eb) => eb.fn.sum<string>('quantity').as('quantity'))
            .where('organization_id', '=', tenant.organizationId)
            .where('product_id', 'in', [...sold.keys()])
            .groupBy('product_id')
            .execute())
            stockBefore.set(row.product_id, toNumber(row.quantity));
        const shortages = [...sold].flatMap(([productId, quantity]) => {
          const stock = stockBefore.get(productId) ?? 0;
          const product = byId.get(productId)!;
          return quantity > stock
            ? [
                {
                  name: product.name,
                  unit: product.unit,
                  sold: quantity,
                  stock,
                },
              ]
            : [];
        });

        const cash = fresh
          .filter((p) => p.method === 'cash')
          .reduce((sum, p) => sum + p.amount, 0);
        const { id } = await trx
          .insertInto('app.sales')
          .values({
            organization_id: tenant.organizationId,
            sale_number: org.next_sale_number,
            customer_id: input.customerId,
            seller_id: device?.soldBy ?? user.userId,
            subtotal: totals.subtotal,
            discount: totals.discount,
            total: totals.total,
            tax_total: totals.taxTotal,
            cash_received: input.cashReceived,
            change_given:
              input.cashReceived === null ? null : input.cashReceived - cash,
            client_operation_id: input.clientOperationId,
            device_id: device?.deviceId ?? null,
            device_ticket: device?.deviceTicket ?? null,
            occurred_at: device?.occurredAt,
            synced_at: device ? new Date() : null,
            price_review: priceReview,
            stock_review: shortages.length > 0,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await trx
          .updateTable('app.organizations')
          .set({ next_sale_number: org.next_sale_number + 1 })
          .where('id', '=', tenant.organizationId)
          .execute();
        await trx
          .insertInto('app.sale_lines')
          .values(
            lines.map(
              (
                {
                  line,
                  product,
                  unit,
                  label,
                  factor,
                  basis,
                  unitPrice,
                  unitCost,
                },
                index,
              ) => {
                const { lineTotal, listTotal, taxAmount } =
                  totals.lines[index]!;
                return {
                  organization_id: tenant.organizationId,
                  sale_id: id,
                  position: index + 1,
                  product_id: product.id,
                  label: line.label ?? product.name,
                  unit: product.unit,
                  product_unit_id: unit?.id ?? null,
                  unit_label: label,
                  unit_factor: factor,
                  price_basis: basis,
                  // A typed total over several pieces may leave a fraction.
                  unit_price: Math.round(unitPrice),
                  quantity: line.quantity,
                  list_total: listTotal === lineTotal ? null : listTotal,
                  line_total: lineTotal,
                  tax_rate_basis_points: product.rate_basis_points,
                  tax_amount: taxAmount,
                  // Cost at the time of the sale, for the margin (ADR-027).
                  unit_cost: unitCost,
                };
              },
            ),
          )
          .execute();
        // Nothing to pay: a repair under the guarantee (ADR-091).
        if (input.payments.length > 0)
          await trx
            .insertInto('app.sale_payments')
            .values(
              input.payments.map((payment, index) => ({
                organization_id: tenant.organizationId,
                sale_id: id,
                method: payment.method,
                provider: payment.provider,
                reference: payment.reference,
                amount: payment.amount,
                from_order: index < (order?.deposits ?? 0),
              })),
            )
            .execute();
        // The goods leave the stock, even below zero: the sale already
        // happened at the counter; the product then shows « Épuisé ».
        const tracked = lines.filter(({ product }) => product.track_stock);
        if (tracked.length > 0)
          await trx
            .insertInto('app.stock_movements')
            .values(
              tracked.map(({ product, baseQuantity }) => ({
                organization_id: tenant.organizationId,
                product_id: product.id,
                kind: 'sale' as const,
                quantity: -baseQuantity,
                sale_id: id,
                client_operation_id: randomUUID(),
                created_by: user.userId,
              })),
            )
            .execute();
        // What went into the dishes leaves too, and comes back with them if
        // the sale is cancelled (ADR-092).
        await this.stock.move(
          trx,
          tenant.organizationId,
          user.userId,
          lines.flatMap(({ product, baseQuantity }) =>
            (recipes.get(product.id)?.lines ?? []).map((ingredient) => ({
              productId: ingredient.productId,
              quantity: -ingredient.quantity * baseQuantity,
            })),
          ),
          '',
          null,
          id,
        );
        await order?.onRecorded(trx, id);
        await this.audit.record(trx, {
          organizationId: tenant.organizationId,
          actorType: 'user',
          actorId: user.userId,
          action: 'sale.completed',
          targetType: 'sale',
          targetId: id,
          metadata: {
            saleNumber: org.next_sale_number,
            total: totals.total,
            discount: totals.discount,
            ...(totals.listSubtotal !== totals.subtotal
              ? { negotiated: totals.listSubtotal - totals.subtotal }
              : {}),
            ...(belowCost.length > 0 ? { belowCost } : {}),
            methods: [...new Set(input.payments.map((p) => p.method))],
            ...(device
              ? {
                  deviceTicket: device.deviceTicket,
                  offline: true,
                  priceReview,
                  ...(device.soldBy ? { soldBy: device.soldBy } : {}),
                }
              : {}),
            ...(shortages.length > 0 ? { stockReview: true } : {}),
          },
          requestId,
        });
        const sale = await this.find(trx, tenant.organizationId, id, null);

        await this.alerts.stockChanged(
          trx,
          tenant.organizationId,
          [...sold].map(([productId, quantity]): StockChange => {
            const product = byId.get(productId)!;
            const before = stockBefore.get(productId) ?? 0;
            return {
              productId,
              name: product.name,
              unit: product.unit,
              threshold: toNullableNumber(product.low_stock_threshold),
              before,
              after: round3(before - quantity),
            };
          }),
        );
        await this.alerts.saleRecorded(trx, {
          organizationId: tenant.organizationId,
          id,
          saleNumber: sale.saleNumber,
          deviceTicket: sale.deviceTicket,
          total: sale.total,
          credit: input.payments
            .filter((p) => p.method === 'credit')
            .reduce((sum, p) => sum + p.amount, 0),
          sellerId: sale.seller.userId,
          sellerEmail: sale.seller.email,
          priceReview,
          shortages,
          belowCost,
          customer,
          nearLimitPercent: org.credit_near_limit_percent,
        });
        return { sale, replayed: false };
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) {
        // The same sale arrived twice at once: answer like a replay.
        const previous = await this.database.db
          .selectFrom('app.sales')
          .select('id')
          .where('organization_id', '=', tenant.organizationId)
          .where('client_operation_id', '=', input.clientOperationId)
          .executeTakeFirst();
        if (previous)
          return {
            sale: await this.find(
              this.database.db,
              tenant.organizationId,
              previous.id,
              null,
            ),
            replayed: true,
          };
      }
      throw error;
    }
  }

  /** Customer of the same shop; on credit, within its credit limit. */
  /** The recipes of these products, at today's purchase prices (ADR-092). */
  private async recipes(
    trx: Executor,
    organizationId: string,
    productIds: string[],
  ): Promise<
    Map<
      string,
      {
        lines: { productId: string; quantity: number }[];
        cost: number | null;
      }
    >
  > {
    const dishes = await trx
      .selectFrom('app.dishes')
      .select(['product_id', 'recipe'])
      .where('organization_id', '=', organizationId)
      .where('product_id', 'in', productIds)
      .where(sql<boolean>`recipe <> '[]'::jsonb`)
      .execute();
    if (dishes.length === 0) return new Map();
    const prices = new Map(
      (
        await trx
          .selectFrom('app.products')
          .select(['id', 'purchase_price'])
          .where('organization_id', '=', organizationId)
          .where('id', 'in', [
            ...new Set(
              dishes.flatMap((d) => d.recipe.map((line) => line.productId)),
            ),
          ])
          .execute()
      ).map((p) => [p.id, toNullableNumber(p.purchase_price)]),
    );
    return new Map(
      dishes.map((dish) => [
        dish.product_id,
        {
          lines: dish.recipe,
          cost: recipeCost(
            dish.recipe.map((line) => ({
              quantity: line.quantity,
              unitCost: prices.get(line.productId) ?? null,
            })),
          ),
        },
      ]),
    );
  }

  private async assertCustomer(
    executor: Executor,
    organizationId: string,
    input: CreateSaleInput,
    currency: string,
  ): Promise<{
    id: string;
    name: string;
    balanceBefore: number;
    limit: number | null;
  } | null> {
    if (!input.customerId) return null;
    const customer = await executor
      .selectFrom('app.customers as c')
      .innerJoin(
        balances(executor, organizationId).as('b'),
        'b.customer_id',
        'c.id',
      )
      .select(['c.id', 'c.name', 'c.status', 'c.credit_limit', 'b.balance'])
      .where('c.organization_id', '=', organizationId)
      .where('c.id', '=', input.customerId)
      .forUpdate(['c'])
      .executeTakeFirst();
    if (!customer || customer.status !== 'active')
      throw invalid('customerId', 'Client inconnu.');
    const credit = input.payments
      .filter((p) => p.method === 'credit')
      .reduce((sum, p) => sum + p.amount, 0);
    const limit = toNullableNumber(customer.credit_limit);
    if (
      credit > 0 &&
      limit !== null &&
      toNumber(customer.balance) + credit > limit
    )
      throw conflict(
        'CREDIT_LIMIT_EXCEEDED',
        `Ce client ne peut pas devoir plus de ${formatAmount(limit, currency)} (il doit déjà ${formatAmount(toNumber(customer.balance), currency)}).`,
      );
    return {
      id: customer.id,
      name: customer.name,
      balanceBefore: toNumber(customer.balance),
      limit,
    };
  }

  // -------------------------------------------------------------------------
  // Cancelling a sale
  // -------------------------------------------------------------------------

  async cancel(
    tenant: TenantContext,
    user: AuthContext,
    id: string,
    input: CancelSaleInput,
    requestId: string | null,
  ): Promise<SaleDto> {
    if (!UUID_RE.test(id)) throw saleNotFound();
    return this.database.db.transaction().execute(async (trx) => {
      const sale = await trx
        .selectFrom('app.sales')
        .select(['id', 'status', 'sale_number', 'total'])
        .where('organization_id', '=', tenant.organizationId)
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!sale) throw saleNotFound();
      if (sale.status === 'cancelled')
        throw conflict(
          'SALE_ALREADY_CANCELLED',
          'Cette vente est déjà annulée.',
        );
      await trx
        .updateTable('app.sales')
        .set({
          status: 'cancelled',
          cancelled_at: new Date(),
          cancelled_by: user.userId,
          cancel_reason: input.reason,
        })
        .where('organization_id', '=', tenant.organizationId)
        .where('id', '=', id)
        .execute();
      // The goods come back to the stock they left.
      const sold = await trx
        .selectFrom('app.stock_movements')
        .select(['product_id', 'quantity'])
        .where('organization_id', '=', tenant.organizationId)
        .where('sale_id', '=', id)
        .where('kind', '=', 'sale')
        .execute();
      if (sold.length > 0)
        await trx
          .insertInto('app.stock_movements')
          .values(
            sold.map((movement) => ({
              organization_id: tenant.organizationId,
              product_id: movement.product_id,
              kind: 'return' as const,
              quantity: -toNumber(movement.quantity),
              sale_id: id,
              reason: `Vente n° ${sale.sale_number} annulée`,
              client_operation_id: randomUUID(),
              created_by: user.userId,
            })),
          )
          .execute();
      await this.audit.record(trx, {
        organizationId: tenant.organizationId,
        actorType: 'user',
        actorId: user.userId,
        action: 'sale.cancelled',
        targetType: 'sale',
        targetId: id,
        metadata: {
          saleNumber: sale.sale_number,
          total: toNumber(sale.total),
          reason: input.reason,
        },
        requestId,
      });
      return this.find(trx, tenant.organizationId, id, null);
    });
  }
}
