import { createHash } from 'node:crypto';
import { Controller, Get, Param } from '@nestjs/common';
import {
  firstNameOf,
  internationalPhone,
  isOpenOrder,
  orderTotals,
  workshopStepOf,
  type PublicOrderDto,
} from '@nagaw/shared';
import { sql } from 'kysely';
import { Public } from '../auth/public.decorator.js';
import { notFound, toNumber } from '../catalog/catalog.errors.js';
import { today } from '../common/today.js';
import { DatabaseService } from '../database/database.service.js';

/** « Mme Sarr »: a title is not a first name; nothing is said then. */
const TITLE = /^(?:mme|mlle|m|mr|dr|pr|madame|monsieur|mademoiselle)\.?$/i;

/**
 * The customer's own page (ADR-088): no session, found by a token of 160
 * bits of which only the sha256 is kept. It says where the outfit is, never
 * a phone number, a full name, a note or what the others ordered.
 */
@Public()
@Controller('public/orders')
export class PublicOrdersController {
  constructor(private readonly database: DatabaseService) {}

  @Get(':token')
  async read(@Param('token') token: string): Promise<PublicOrderDto> {
    const lost = () =>
      notFound('ORDER_NOT_FOUND', 'Commande introuvable. Vérifiez le lien.');
    if (!/^[0-9a-f]{40}$/.test(token)) throw lost();
    const db = this.database.db;
    const row = await db
      .selectFrom('app.orders as o')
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
        'o.workshop_step',
        'o.lines',
        'o.items_total',
        'o.delivery_fee',
        'o.fitting_time',
        sql<string>`o.due_on::text`.as('due_day'),
        sql<string | null>`o.fitting_on::text`.as('fitting_day'),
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
      .where('o.source', '=', 'counter')
      .where('g.status', '=', 'active')
      .executeTakeFirst();
    if (!row) throw lost();
    const payments = await db
      .selectFrom('app.order_payments')
      .select(['kind', 'amount'])
      .where('organization_id', '=', row.organization_id)
      .where('order_id', '=', row.id)
      .execute();
    const { remaining } = orderTotals({
      itemsTotal: toNumber(row.items_total),
      deliveryFee: toNumber(row.delivery_fee),
      payments: payments.map((p) => ({
        kind: p.kind,
        amount: toNumber(p.amount),
      })),
    });
    const open = isOpenOrder(row.status);
    return {
      shopName: row.shop_name,
      whatsapp: internationalPhone(
        row.storefront_whatsapp || row.phone,
        row.phone_country_code,
      ),
      number: row.number,
      firstName: TITLE.test(firstNameOf(row.customer_name))
        ? ''
        : firstNameOf(row.customer_name),
      state: open
        ? 'open'
        : row.status === 'delivered'
          ? 'delivered'
          : 'cancelled',
      step: workshopStepOf(row.status, row.workshop_step),
      outfits: row.lines.map((line) => ({
        label: line.label,
        color: line.fabric?.color ?? null,
      })),
      dueOn: row.due_day,
      fitting: row.fitting_day
        ? {
            on: row.fitting_day,
            time: row.fitting_time?.slice(0, 5) ?? null,
          }
        : null,
      // Closed: nothing is asked any more.
      remaining: open ? remaining : 0,
      currency: row.default_currency,
      today: today(row.timezone),
    };
  }
}
