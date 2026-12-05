import { Injectable } from '@nestjs/common';
import {
  computeDocumentTotals,
  monthPeriod,
  PAYMENT_METHODS,
  roleHasPermission,
  shareBasisPoints,
  type PaymentMethod,
  type ProductKind,
  type PeriodQuery,
  type ShopSummaryDto,
  type StatsSummaryDto,
  type Unit,
} from '@nagaw/shared';
import { sql } from 'kysely';
import { invalid, toNumber } from '../catalog/catalog.errors.js';
import type { TenantContext } from '../common/request-context.js';
import { today } from '../common/today.js';
import { DatabaseService } from '../database/database.service.js';
import { DocumentsService } from '../documents/documents.service.js';
import { renderMonthReportPdf } from './report-pdf.js';
import { addDays, TreasuryService } from './treasury.service.js';

/**
 * Sales figures of a period (ADR-027). A sale belongs to the calendar day
 * of its `occurred_at` in the shop's time zone; cancelled sales count for
 * nothing. A line's share of the discount is in proportion of its amount.
 * The invoices paid count in the revenue on the day of each payment, like
 * in the treasury (ADR-080); a payment copied from a sale is that sale.
 */
@Injectable()
export class StatsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly treasury: TreasuryService,
    private readonly documents: DocumentsService,
  ) {}

  /**
   * The sales report of a month as a PDF (ADR-082): the figures of the
   * month, with the identity and the logo of the shop.
   */
  async monthReport(
    tenant: TenantContext,
    month: string,
  ): Promise<{ data: Uint8Array; fileName: string }> {
    const organizationId = tenant.organizationId;
    const [stats, shop, logo] = await Promise.all([
      this.summary(tenant, monthPeriod(month)),
      this.documents.shop(this.database.db, organizationId),
      this.documents.logo(organizationId),
    ]);
    const data = await renderMonthReportPdf({
      shop: this.documents.identity(shop),
      currency: shop.default_currency,
      month,
      stats,
      madeOn: today(shop.timezone),
      logo,
    });
    return { data, fileName: `rapport-ventes-${month}` };
  }

  private async period(organizationId: string, query: PeriodQuery) {
    const timeZone = await this.treasury.timeZone(
      this.database.db,
      organizationId,
    );
    const to = query.to ?? today(timeZone);
    const from = query.from ?? to;
    if (from > to) throw invalid('to', 'La fin est avant le début.');
    return { timeZone, from, to };
  }

  async summary(
    tenant: TenantContext,
    query: PeriodQuery,
  ): Promise<StatsSummaryDto> {
    const db = this.database.db;
    const organizationId = tenant.organizationId;
    const { timeZone, from, to } = await this.period(organizationId, query);
    const inPeriod = sql`s.organization_id = ${organizationId} and s.status = 'completed'
      and (s.occurred_at at time zone ${timeZone})::date between ${from} and ${to}`;

    const [totals, methods, days, margin, top, slow, expenses, kinds, paid] =
      await Promise.all([
        sql<{ count: string; revenue: string; discount: string; tax: string }>`
        select count(*) as count, coalesce(sum(total), 0) as revenue,
               coalesce(sum(discount), 0) as discount, coalesce(sum(tax_total), 0) as tax
          from app.sales s where ${inPeriod}`.execute(db),
        sql<{ method: PaymentMethod; amount: string }>`
        select p.method, sum(p.amount) as amount
          from app.sale_payments p
          join app.sales s on s.organization_id = p.organization_id and s.id = p.sale_id
         where ${inPeriod}
         group by p.method`.execute(db),
        sql<{ day: string; revenue: string; count: string }>`
        select d.day::date::text as day, coalesce(sum(s.total), 0) as revenue, count(s.id) as count
          from generate_series(${from}::date, ${to}::date, interval '1 day') as d(day)
          left join app.sales s on ${inPeriod}
               and (s.occurred_at at time zone ${timeZone})::date = d.day::date
         group by d.day order by d.day`.execute(db),
        sql<{ costed_revenue: string; cost: string }>`
        select coalesce(round(sum(l.line_total::numeric * s.total / nullif(s.subtotal, 0))), 0) as costed_revenue,
               coalesce(round(sum(l.base_quantity * l.unit_cost)), 0) as cost
          from app.sale_lines l
          join app.sales s on s.organization_id = l.organization_id and s.id = l.sale_id
         where ${inPeriod} and l.unit_cost is not null`.execute(db),
        sql<{
          product_id: string;
          label: string;
          unit: Unit;
          quantity: string;
          revenue: string;
        }>`
        select l.product_id, p.name as label, p.unit, sum(l.base_quantity) as quantity,
               coalesce(round(sum(l.line_total::numeric * s.total / nullif(s.subtotal, 0))), 0) as revenue
          from app.sale_lines l
          join app.sales s on s.organization_id = l.organization_id and s.id = l.sale_id
          join app.products p on p.organization_id = l.organization_id and p.id = l.product_id
         where ${inPeriod}
         group by l.product_id, p.name, p.unit
         order by revenue desc, quantity desc
         limit 10`.execute(db),
        sql<{ id: string; name: string; unit: Unit; stock: string }>`
        select p.id, p.name, p.unit, st.quantity as stock
          from app.products p
          join (select product_id, sum(quantity) as quantity from app.stock_movements
                 where organization_id = ${organizationId} group by product_id) st
            on st.product_id = p.id
         where p.organization_id = ${organizationId} and p.status = 'active' and p.track_stock
           and st.quantity > 0
           and not exists (
             select 1 from app.sale_lines l
               join app.sales s on s.organization_id = l.organization_id and s.id = l.sale_id
              where l.organization_id = p.organization_id and l.product_id = p.id and ${inPeriod})
         order by st.quantity * p.sale_price desc, p.name
         limit 10`.execute(db),
        sql<{ amount: string }>`
        select coalesce(sum(amount), 0) as amount from app.expenses
         where organization_id = ${organizationId} and status = 'recorded'
           and occurred_on between ${from} and ${to}`.execute(db),
        // Products and services (ADR-071), after each sale's discount.
        sql<{ kind: ProductKind; revenue: string }>`
        select p.kind,
               coalesce(round(sum(l.line_total::numeric * s.total / nullif(s.subtotal, 0))), 0) as revenue
          from app.sale_lines l
          join app.sales s on s.organization_id = l.organization_id and s.id = l.sale_id
          join app.products p on p.organization_id = l.organization_id and p.id = l.product_id
         where ${inPeriod}
         group by p.kind`.execute(db),
        this.invoicePayments(organizationId, from, to),
      ]);

    const row = totals.rows[0]!;
    const count = toNumber(row.count);
    const salesRevenue = toNumber(row.revenue);
    const revenue = salesRevenue + paid.amount;
    const costedRevenue = toNumber(margin.rows[0]!.costed_revenue);
    const byMethod = Object.fromEntries(
      PAYMENT_METHODS.map((m) => [m, 0]),
    ) as Record<PaymentMethod, number>;
    for (const m of methods.rows) byMethod[m.method] = toNumber(m.amount);
    const byKind: Record<ProductKind, number> = { product: 0, service: 0 };
    for (const k of kinds.rows) byKind[k.kind] = toNumber(k.revenue);
    byKind.product += paid.byKind.product;
    byKind.service += paid.byKind.service;
    return {
      from,
      to,
      salesCount: count,
      revenue,
      salesRevenue,
      invoices: { count: paid.count, amount: paid.amount },
      discount: toNumber(row.discount),
      taxTotal: toNumber(row.tax),
      averageBasket: count === 0 ? 0 : Math.round(salesRevenue / count),
      margin: {
        amount: costedRevenue - toNumber(margin.rows[0]!.cost),
        costedRevenue,
        coverageBasisPoints: shareBasisPoints(costedRevenue, revenue),
      },
      byMethod,
      byKind,
      days: days.rows.map((d) => ({
        day: d.day,
        revenue: toNumber(d.revenue) + (paid.byDay.get(d.day) ?? 0),
        count: toNumber(d.count),
      })),
      topProducts: top.rows.map((p) => ({
        productId: p.product_id,
        label: p.label,
        unit: p.unit,
        quantity: toNumber(p.quantity),
        revenue: toNumber(p.revenue),
      })),
      slowProducts: slow.rows.map((p) => ({
        id: p.id,
        name: p.name,
        unit: p.unit,
        stockQuantity: toNumber(p.stock),
      })),
      expenses: toNumber(expenses.rows[0]!.amount),
    };
  }

  /**
   * The invoice payments of the period (ADR-080), not those copied from a
   * sale: their total, the invoices they pay, by day, and shared between
   * products and services like in the accounts (ADR-046: a free line is a
   * service).
   */
  private async invoicePayments(
    organizationId: string,
    from: string,
    to: string,
  ): Promise<{
    count: number;
    amount: number;
    byDay: Map<string, number>;
    byKind: Record<ProductKind, number>;
  }> {
    const db = this.database.db;
    const { rows } = await sql<{
      invoice_id: string;
      day: string;
      amount: string;
    }>`
      select invoice_id, paid_on::text as day, sum(amount) as amount
        from app.invoice_payments
       where organization_id = ${organizationId} and not from_sale
         and paid_on between ${from} and ${to}
       group by invoice_id, paid_on`.execute(db);
    const byDay = new Map<string, number>();
    const byKind: Record<ProductKind, number> = { product: 0, service: 0 };
    if (rows.length === 0) return { count: 0, amount: 0, byDay, byKind };

    const invoiceIds = [...new Set(rows.map((r) => r.invoice_id))];
    const invoices = await db
      .selectFrom('app.invoices')
      .select(['id', 'lines'])
      .where('organization_id', '=', organizationId)
      .where('id', 'in', invoiceIds)
      .execute();
    const productIds = [
      ...new Set(
        invoices.flatMap((i) => i.lines.flatMap((l) => l.productId ?? [])),
      ),
    ];
    const kinds = new Map(
      productIds.length === 0
        ? []
        : (
            await db
              .selectFrom('app.products')
              .select(['id', 'kind'])
              .where('organization_id', '=', organizationId)
              .where('id', 'in', productIds)
              .execute()
          ).map((p) => [p.id, p.kind]),
    );
    const services = new Map<string, number>();
    for (const invoice of invoices) {
      const { lineTotals } = computeDocumentTotals(invoice.lines, 0);
      let goods = 0;
      let service = 0;
      invoice.lines.forEach((line, index) => {
        const total = lineTotals[index] ?? 0;
        if (line.productId && kinds.get(line.productId) === 'product')
          goods += total;
        else service += total;
      });
      // The share of services in what the invoice sells.
      services.set(
        invoice.id,
        goods + service > 0 ? service / (goods + service) : 1,
      );
    }

    let amount = 0;
    for (const row of rows) {
      const value = toNumber(row.amount);
      amount += value;
      byDay.set(row.day, (byDay.get(row.day) ?? 0) + value);
      const service = Math.round(value * (services.get(row.invoice_id) ?? 1));
      byKind.service += service;
      byKind.product += value - service;
    }
    return { count: invoiceIds.length, amount, byDay, byKind };
  }

  /**
   * Today and the period in each active shop of the person where their
   * role may read statistics: a membership is checked for every shop.
   */
  async shops(userId: string, query: PeriodQuery): Promise<ShopSummaryDto[]> {
    const db = this.database.db;
    const memberships = await db
      .selectFrom('app.organization_memberships as m')
      .innerJoin('app.organizations as o', 'o.id', 'm.organization_id')
      .select(['o.id', 'o.name', 'o.timezone', 'o.default_currency', 'm.role'])
      .where('m.user_id', '=', userId)
      .where('m.status', '=', 'active')
      .where('o.status', '=', 'active')
      .orderBy('o.name')
      .execute();
    const readable = memberships.filter((m) =>
      roleHasPermission(m.role, 'stats.read'),
    );
    return Promise.all(
      readable.map(async (shop) => {
        const day = today(shop.timezone);
        const to = query.to ?? day;
        const from = query.from ?? addDays(to, -29);
        const { rows } = await sql<{
          today_revenue: string;
          today_count: string;
          revenue: string;
          count: string;
        }>`
          select coalesce(sum(total) filter (where d = ${day}), 0) as today_revenue,
                 count(*) filter (where sale and d = ${day}) as today_count,
                 coalesce(sum(total) filter (where d between ${from} and ${to}), 0) as revenue,
                 count(*) filter (where sale and d between ${from} and ${to}) as count
            from (select total, (occurred_at at time zone ${shop.timezone})::date as d, true as sale
                    from app.sales where organization_id = ${shop.id} and status = 'completed'
                  union all
                  -- The invoices paid, on the day of the payment (ADR-080).
                  select amount, paid_on, false
                    from app.invoice_payments
                   where organization_id = ${shop.id} and not from_sale) s`.execute(
          db,
        );
        const r = rows[0]!;
        return {
          organizationId: shop.id,
          name: shop.name,
          currency: shop.default_currency,
          role: shop.role,
          today: {
            revenue: toNumber(r.today_revenue),
            count: toNumber(r.today_count),
          },
          period: { revenue: toNumber(r.revenue), count: toNumber(r.count) },
        };
      }),
    );
  }
}
